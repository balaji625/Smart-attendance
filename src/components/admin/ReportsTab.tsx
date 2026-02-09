import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText, Download, Filter, Calendar, Building, GraduationCap,
  Users, BarChart3, FileSpreadsheet, Eye, X, Printer, Table
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dbGet } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRANCH_OPTIONS, YEAR_OPTIONS } from '@/lib/sharedConstants';

interface PreviewData {
  columns: { header: string; dataKey: string }[];
  data: any[];
  title: string;
}

const ReportsTab: React.FC = () => {
  const { user, userData } = useAuth();
  const [loading, setLoading] = useState(false);
  const [reportType, setReportType] = useState('attendance-summary');
  const [branchFilter, setBranchFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);

  const reportTypes = [
    { id: 'attendance-summary', label: 'Attendance Summary', icon: BarChart3 },
    { id: 'low-attendance', label: 'Low Attendance Alert (<75%)', icon: Users },
    { id: 'all-students', label: 'Complete Student Database', icon: GraduationCap },
    { id: 'session-summary', label: 'Session Analytics', icon: Calendar },
    { id: 'branch-performance', label: 'Branch Performance', icon: Building },
  ];

  const generateReportData = async () => {
    const sessions = await dbGet('attendance_sessions');
    const students = await dbGet('students');

    if (!sessions || !students) {
      return null;
    }

    const adminSessions = Object.values(sessions);
    const adminStudents = Object.entries(students)
      .filter(([_, s]: [string, any]) => s.adminEmail === userData?.email)
      .map(([id, s]: [string, any]) => ({ id, ...s }));

    // Apply filters
    let filteredStudents = [...adminStudents];
    if (branchFilter) {
      filteredStudents = filteredStudents.filter((s: any) => s.branch === branchFilter);
    }
    if (yearFilter) {
      filteredStudents = filteredStudents.filter((s: any) => s.year === yearFilter);
    }

    // Calculate attendance for each student
    const studentAttendance: Record<string, { attended: number; total: number }> = {};
    filteredStudents.forEach((student: any) => {
      studentAttendance[student.id] = { attended: 0, total: 0 };
    });

    adminSessions.forEach((session: any) => {
      if (startDate && session.date < startDate) return;
      if (endDate && session.date > endDate) return;

      filteredStudents.forEach((student: any) => {
        if (student.branch === session.branch && student.year === session.year) {
          studentAttendance[student.id].total++;
          if (session.attendees && session.attendees[student.id]) {
            studentAttendance[student.id].attended++;
          }
        }
      });
    });

    let tableData: any[] = [];
    let columns: { header: string; dataKey: string }[] = [];
    let title = '';

    if (reportType === 'attendance-summary' || reportType === 'all-students') {
      title = reportType === 'attendance-summary' ? 'Attendance Summary Report' : 'Complete Student Database';
      columns = [
        { header: 'Name', dataKey: 'name' },
        { header: 'Roll No.', dataKey: 'rollNumber' },
        { header: 'Branch', dataKey: 'branch' },
        { header: 'Year', dataKey: 'year' },
        { header: 'Email', dataKey: 'email' },
        { header: 'Attended', dataKey: 'attended' },
        { header: 'Total', dataKey: 'total' },
        { header: 'Percentage', dataKey: 'percentage' }
      ];

      tableData = filteredStudents.map((student: any) => ({
        name: student.name,
        rollNumber: student.rollNumber,
        branch: student.branch,
        year: student.year,
        email: student.email,
        attended: studentAttendance[student.id]?.attended || 0,
        total: studentAttendance[student.id]?.total || 0,
        percentage: studentAttendance[student.id]?.total > 0
          ? `${Math.round((studentAttendance[student.id].attended / studentAttendance[student.id].total) * 100)}%`
          : '0%'
      }));
    } else if (reportType === 'low-attendance') {
      title = 'Low Attendance Alert Report (<75%)';
      columns = [
        { header: 'Name', dataKey: 'name' },
        { header: 'Roll No.', dataKey: 'rollNumber' },
        { header: 'Branch', dataKey: 'branch' },
        { header: 'Year', dataKey: 'year' },
        { header: 'Email', dataKey: 'email' },
        { header: 'Parent Email', dataKey: 'parentEmail' },
        { header: 'Attendance %', dataKey: 'percentage' },
        { header: 'Sessions Missed', dataKey: 'missed' }
      ];

      tableData = filteredStudents
        .filter((student: any) => {
          const att = studentAttendance[student.id];
          return att && att.total > 0 && (att.attended / att.total) < 0.75;
        })
        .map((student: any) => ({
          name: student.name,
          rollNumber: student.rollNumber,
          branch: student.branch,
          year: student.year,
          email: student.email,
          parentEmail: student.parentEmail || 'N/A',
          percentage: `${Math.round((studentAttendance[student.id].attended / studentAttendance[student.id].total) * 100)}%`,
          missed: studentAttendance[student.id].total - studentAttendance[student.id].attended
        }));
    } else if (reportType === 'session-summary') {
      title = 'Session Analytics Report';
      columns = [
        { header: 'Date', dataKey: 'date' },
        { header: 'Subject', dataKey: 'subject' },
        { header: 'Branch', dataKey: 'branch' },
        { header: 'Year', dataKey: 'year' },
        { header: 'Duration (min)', dataKey: 'duration' },
        { header: 'Attendees', dataKey: 'attendees' },
        { header: 'Status', dataKey: 'status' }
      ];

      tableData = adminSessions
        .filter((s: any) => {
          if (startDate && s.date < startDate) return false;
          if (endDate && s.date > endDate) return false;
          if (branchFilter && s.branch !== branchFilter) return false;
          if (yearFilter && s.year !== yearFilter) return false;
          return true;
        })
        .map((session: any) => ({
          date: session.date,
          subject: session.subject,
          branch: session.branch,
          year: session.year,
          duration: session.duration || 'N/A',
          attendees: session.attendees ? Object.keys(session.attendees).length : 0,
          status: session.status || 'completed'
        }));
    } else if (reportType === 'branch-performance') {
      title = 'Branch Performance Report';
      columns = [
        { header: 'Branch', dataKey: 'branch' },
        { header: 'Total Students', dataKey: 'totalStudents' },
        { header: 'Avg Attendance', dataKey: 'avgAttendance' },
        { header: 'Total Sessions', dataKey: 'sessions' },
        { header: 'High Performers (≥90%)', dataKey: 'highPerformers' },
        { header: 'Low Performers (<75%)', dataKey: 'lowPerformers' }
      ];

      const branches = ['CSE', 'ECE', 'ECS', 'MECH', 'CIVIL', 'EEE', 'AI_ML', 'DATA_SCIENCE'];
      tableData = branches.map(branch => {
        const branchStudents = adminStudents.filter((s: any) => s.branch === branch);
        const branchSessions = adminSessions.filter((s: any) => s.branch === branch);

        let totalAttendance = 0;
        let totalPossible = 0;
        let highPerformers = 0;
        let lowPerformers = 0;

        branchStudents.forEach((student: any) => {
          let studentAttended = 0;
          let studentTotal = 0;

          branchSessions.forEach((session: any) => {
            if (session.year === student.year) {
              studentTotal++;
              totalPossible++;
              if (session.attendees && session.attendees[student.id]) {
                studentAttended++;
                totalAttendance++;
              }
            }
          });

          if (studentTotal > 0) {
            const percentage = (studentAttended / studentTotal) * 100;
            if (percentage >= 90) highPerformers++;
            else if (percentage < 75) lowPerformers++;
          }
        });

        return {
          branch,
          totalStudents: branchStudents.length,
          avgAttendance: totalPossible > 0 ? `${Math.round((totalAttendance / totalPossible) * 100)}%` : 'N/A',
          sessions: branchSessions.length,
          highPerformers,
          lowPerformers
        };
      }).filter(b => b.totalStudents > 0);
    }

    return { columns, data: tableData, title };
  };

  const handlePreview = async () => {
    setLoading(true);
    try {
      const data = await generateReportData();
      if (!data || data.data.length === 0) {
        toast.error('No data available for preview');
        setLoading(false);
        return;
      }
      setPreviewData(data);
      setShowPreview(true);
    } catch (error) {
      console.error('Preview error:', error);
      toast.error('Failed to generate preview');
    } finally {
      setLoading(false);
    }
  };

  const generatePDF = async () => {
    setLoading(true);
    try {
      const reportData = await generateReportData();

      if (!reportData || reportData.data.length === 0) {
        toast.error('No data available for report');
        setLoading(false);
        return;
      }

      // Create PDF
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();

      // Header
      doc.setFillColor(29, 78, 216);
      doc.rect(0, 0, pageWidth, 40, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(22);
      doc.setFont('helvetica', 'bold');
      doc.text('Smart Attendance System', pageWidth / 2, 20, { align: 'center' });
      doc.setFontSize(12);
      doc.setFont('helvetica', 'normal');
      doc.text(reportData.title, pageWidth / 2, 32, { align: 'center' });

      // Institution info
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(11);
      doc.text(`Institution: ${userData?.collegeName || 'N/A'}`, 14, 55);
      doc.text(`Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`, 14, 62);
      doc.text(`Report Period: ${startDate || 'All time'} - ${endDate || 'Present'}`, 14, 69);
      doc.text(`Total Records: ${reportData.data.length}`, 14, 76);

      // Generate table
      autoTable(doc, {
        startY: 85,
        head: [reportData.columns.map(c => c.header)],
        body: reportData.data.map(row => reportData.columns.map(c => row[c.dataKey])),
        theme: 'striped',
        headStyles: {
          fillColor: [29, 78, 216],
          textColor: 255,
          fontStyle: 'bold'
        },
        styles: {
          fontSize: 9,
          cellPadding: 4
        },
        alternateRowStyles: {
          fillColor: [240, 242, 255]
        }
      });

      // Footer
      const pageCount = doc.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(9);
        doc.setTextColor(128, 128, 128);
        doc.text(
          `Page ${i} of ${pageCount} | Smart Attendance System | Enterprise Report`,
          pageWidth / 2,
          doc.internal.pageSize.getHeight() - 10,
          { align: 'center' }
        );
      }

      // Save
      doc.save(`attendance_report_${reportType}_${new Date().toISOString().split('T')[0]}.pdf`);
      toast.success('PDF report generated successfully!');
    } catch (error) {
      console.error('PDF generation error:', error);
      toast.error('Failed to generate PDF report');
    } finally {
      setLoading(false);
    }
  };

  const generateExcel = async () => {
    setLoading(true);
    try {
      const reportData = await generateReportData();

      if (!reportData || reportData.data.length === 0) {
        toast.error('No data available for export');
        setLoading(false);
        return;
      }

      // Create CSV content (Excel compatible)
      const headers = reportData.columns.map(c => c.header).join(',');
      const rows = reportData.data.map(row =>
        reportData.columns.map(c => {
          const value = row[c.dataKey];
          // Escape commas and quotes in values
          if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        }).join(',')
      );

      const csvContent = [
        `"${reportData.title}"`,
        `"Institution: ${userData?.collegeName || 'N/A'}"`,
        `"Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}"`,
        `"Period: ${startDate || 'All time'} - ${endDate || 'Present'}"`,
        '',
        headers,
        ...rows
      ].join('\n');

      // Create and download file
      const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `attendance_report_${reportType}_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success('Excel (CSV) report downloaded successfully!');
    } catch (error) {
      console.error('Excel generation error:', error);
      toast.error('Failed to generate Excel report');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <FileText className="w-6 h-6 text-primary" />
            Enterprise Reports & Analytics
          </h2>
          <p className="text-muted-foreground text-sm mt-1">
            Generate comprehensive reports with advanced filtering and multiple export formats
          </p>
        </div>

        {/* Report Type Selection */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
          {reportTypes.map((type) => (
            <button
              key={type.id}
              onClick={() => setReportType(type.id)}
              className={`p-4 rounded-xl border transition-all text-left ${reportType === type.id
                  ? 'bg-primary/10 border-primary/50 text-primary'
                  : 'bg-muted/30 border-border/50 text-muted-foreground hover:bg-muted/50'
                }`}
            >
              <type.icon className="w-6 h-6 mb-2" />
              <p className="font-medium">{type.label}</p>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">Branch</label>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="w-full h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
            >
              <option value="">All Branches</option>
              {BRANCH_OPTIONS.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.shortName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">Year</label>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-full h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
            >
              <option value="">All Years</option>
              {YEAR_OPTIONS.map((year) => (
                <option key={year.id} value={year.id}>{year.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={handlePreview}
            disabled={loading}
            variant="outline"
            className="flex items-center gap-2"
          >
            <Eye className="w-4 h-4" />
            Preview Report
          </Button>

          <Button
            onClick={generatePDF}
            disabled={loading}
            className="bg-gradient-primary hover:opacity-90 flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </Button>

          <Button
            onClick={generateExcel}
            disabled={loading}
            className="bg-success hover:bg-success/90 flex items-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Download Excel
          </Button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="glass rounded-2xl p-5 border border-border/50">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-primary/10 rounded-lg">
              <FileText className="w-5 h-5 text-primary" />
            </div>
            <span className="text-muted-foreground text-sm">PDF Reports</span>
          </div>
          <p className="text-2xl font-bold text-foreground">Professional</p>
          <p className="text-xs text-muted-foreground">With headers, tables & pagination</p>
        </div>

        <div className="glass rounded-2xl p-5 border border-border/50">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-success/10 rounded-lg">
              <FileSpreadsheet className="w-5 h-5 text-success" />
            </div>
            <span className="text-muted-foreground text-sm">Excel Export</span>
          </div>
          <p className="text-2xl font-bold text-foreground">CSV Format</p>
          <p className="text-xs text-muted-foreground">Compatible with Excel & Sheets</p>
        </div>

        <div className="glass rounded-2xl p-5 border border-border/50">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-warning/10 rounded-lg">
              <Eye className="w-5 h-5 text-warning" />
            </div>
            <span className="text-muted-foreground text-sm">Live Preview</span>
          </div>
          <p className="text-2xl font-bold text-foreground">Interactive</p>
          <p className="text-xs text-muted-foreground">Preview before downloading</p>
        </div>
      </div>

      {/* Preview Modal */}
      <AnimatePresence>
        {showPreview && previewData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setShowPreview(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-card rounded-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-4 border-b border-border flex items-center justify-between bg-muted/30">
                <div>
                  <h3 className="text-lg font-bold text-foreground">{previewData.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {previewData.data.length} records • {userData?.collegeName}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button onClick={generatePDF} size="sm" className="bg-gradient-primary">
                    <Download className="w-4 h-4 mr-2" />
                    PDF
                  </Button>
                  <Button onClick={generateExcel} size="sm" className="bg-success hover:bg-success/90">
                    <FileSpreadsheet className="w-4 h-4 mr-2" />
                    Excel
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setShowPreview(false)}>
                    <X className="w-5 h-5" />
                  </Button>
                </div>
              </div>

              {/* Table Preview */}
              <div className="overflow-auto max-h-[calc(90vh-80px)]">
                <table className="w-full">
                  <thead className="bg-primary text-primary-foreground sticky top-0">
                    <tr>
                      {previewData.columns.map((col, i) => (
                        <th key={i} className="px-4 py-3 text-left text-sm font-medium">
                          {col.header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.data.map((row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className={`border-b border-border/30 ${rowIndex % 2 === 0 ? 'bg-muted/20' : ''}`}
                      >
                        {previewData.columns.map((col, colIndex) => (
                          <td key={colIndex} className="px-4 py-3 text-sm text-foreground">
                            {row[col.dataKey]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>

                {previewData.data.length === 0 && (
                  <div className="text-center py-12 text-muted-foreground">
                    <Table className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p>No data available for the selected filters</p>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ReportsTab;