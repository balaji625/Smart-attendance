import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  GraduationCap, Search, Filter, User, Mail, Building, Calendar,
  Percent, Eye, Trash2, X, MoreVertical, Download, FileSpreadsheet,
  FileText, Printer
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dbListen, dbRemove, dbGet } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRANCH_OPTIONS, YEAR_OPTIONS } from '@/lib/sharedConstants';

interface Student {
  uid: string;
  name: string;
  email: string;
  rollNumber: string;
  branch: string;
  year: string;
  parentEmail: string;
  photoURL?: string;
  status: string;
  createdAt: number;
  approvedAt?: number;
}

const StudentsTab: React.FC = () => {
  const { user, userData } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [attendanceFilter, setAttendanceFilter] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentAttendance, setStudentAttendance] = useState<Record<string, number>>({});
  const [showExportMenu, setShowExportMenu] = useState(false);

  useEffect(() => {
    const unsubscribe = dbListen(`students`, (data) => {
      if (data) {
        const studentsList = Object.entries(data)
          .map(([uid, student]: [string, any]) => ({ uid, ...student }))
          .filter((s) => s.adminEmail === userData?.email)
          .sort((a, b) => (b.approvedAt || b.createdAt) - (a.approvedAt || a.createdAt));
        setStudents(studentsList);
        setFilteredStudents(studentsList);

        // Calculate attendance for each student
        calculateAttendance(studentsList);
      } else {
        setStudents([]);
        setFilteredStudents([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [userData]);

  const calculateAttendance = async (studentsList: Student[]) => {
    try {
      const sessions = await dbGet('attendance_sessions');
      if (!sessions) return;

      const attendanceMap: Record<string, number> = {};

      studentsList.forEach((student) => {
        let attended = 0;
        let total = 0;

        Object.values(sessions).forEach((session: any) => {
          if (session.branch === student.branch &&
            session.year === student.year) {
            total++;
            if (session.attendees && session.attendees[student.uid]) {
              attended++;
            }
          }
        });

        attendanceMap[student.uid] = total > 0 ? Math.round((attended / total) * 100) : 0;
      });

      setStudentAttendance(attendanceMap);
    } catch (error) {
      console.error('Attendance calculation error:', error);
    }
  };

  useEffect(() => {
    let filtered = [...students];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.email.toLowerCase().includes(query) ||
          s.rollNumber.toLowerCase().includes(query)
      );
    }

    if (branchFilter) {
      filtered = filtered.filter((s) => s.branch === branchFilter);
    }

    if (yearFilter) {
      filtered = filtered.filter((s) => s.year === yearFilter);
    }

    if (attendanceFilter) {
      filtered = filtered.filter((s) => {
        const attendance = studentAttendance[s.uid] || 0;
        switch (attendanceFilter) {
          case 'excellent':
            return attendance >= 90;
          case 'good':
            return attendance >= 75 && attendance < 90;
          case 'poor':
            return attendance < 75;
          default:
            return true;
        }
      });
    }

    setFilteredStudents(filtered);
  }, [searchQuery, branchFilter, yearFilter, attendanceFilter, students, studentAttendance]);

  const handleRemoveStudent = async (student: Student) => {
    if (!confirm(`Are you sure you want to remove ${student.name}?`)) return;

    try {
      await dbRemove(`students/${student.uid}`);
      await dbRemove(`face_embeddings/${student.uid}`);
      toast.success(`${student.name} has been removed`);
    } catch (error) {
      console.error('Remove student error:', error);
      toast.error('Failed to remove student');
    }
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // Header
    doc.setFillColor(29, 78, 216);
    doc.rect(0, 0, pageWidth, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text('Student Directory', pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(userData?.collegeName || 'Institution', pageWidth / 2, 32, { align: 'center' });

    // Info
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`, 14, 52);
    doc.text(`Total Students: ${filteredStudents.length}`, 14, 59);
    doc.text(`Filters: ${branchFilter || 'All Branches'} | ${yearFilter || 'All Years'}`, 14, 66);

    // Table
    autoTable(doc, {
      startY: 75,
      head: [['Name', 'Roll No.', 'Branch', 'Year', 'Email', 'Attendance']],
      body: filteredStudents.map(s => [
        s.name,
        s.rollNumber,
        s.branch,
        s.year,
        s.email,
        `${studentAttendance[s.uid] || 0}%`
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [29, 78, 216],
        textColor: 255,
        fontStyle: 'bold'
      },
      styles: {
        fontSize: 9,
        cellPadding: 3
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
        `Page ${i} of ${pageCount} | Smart Attendance System`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 10,
        { align: 'center' }
      );
    }

    doc.save(`student_directory_${new Date().toISOString().split('T')[0]}.pdf`);
    toast.success('PDF exported successfully!');
    setShowExportMenu(false);
  };

  const exportToExcel = () => {
    const headers = ['Name', 'Roll No.', 'Branch', 'Year', 'Email', 'Parent Email', 'Attendance %', 'Enrolled Date'];
    const rows = filteredStudents.map(s => [
      s.name,
      s.rollNumber,
      s.branch,
      s.year,
      s.email,
      s.parentEmail || 'N/A',
      `${studentAttendance[s.uid] || 0}%`,
      new Date(s.approvedAt || s.createdAt).toLocaleDateString()
    ]);

    const csvContent = [
      `"Student Directory - ${userData?.collegeName || 'Institution'}"`,
      `"Generated: ${new Date().toLocaleDateString()}"`,
      '',
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `student_directory_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success('Excel (CSV) exported successfully!');
    setShowExportMenu(false);
  };

  const getAttendanceColor = (percentage: number) => {
    if (percentage >= 90) return 'text-success bg-success/10';
    if (percentage >= 75) return 'text-warning bg-warning/10';
    return 'text-destructive bg-destructive/10';
  };

  const branchNames: Record<string, string> = {
    'CIVIL': 'Civil Engineering',
    'ECE': 'Electronics & Communication',
    'ECS': 'Emerging Technologies',
    'CSE': 'Computer Science',
    'EEE': 'Electrical & Electronics',
    'MECH': 'Mechanical Engineering',
    'AI_ML': 'AI & Machine Learning',
    'DATA_SCIENCE': 'Data Science'
  };

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
              <GraduationCap className="w-6 h-6 text-primary" />
              Student Management
            </h2>
            <p className="text-muted-foreground text-sm mt-1">
              Comprehensive student database with attendance analytics
            </p>
          </div>

          {/* Export Dropdown */}
          <div className="relative">
            <Button
              onClick={() => setShowExportMenu(!showExportMenu)}
              variant="outline"
              className="flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export
            </Button>

            <AnimatePresence>
              {showExportMenu && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="absolute right-0 top-full mt-2 bg-card rounded-xl shadow-lg border border-border z-10 overflow-hidden min-w-[180px]"
                >
                  <button
                    onClick={exportToPDF}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
                  >
                    <FileText className="w-4 h-4 text-primary" />
                    <div>
                      <p className="text-sm font-medium text-foreground">Export PDF</p>
                      <p className="text-xs text-muted-foreground">Professional document</p>
                    </div>
                  </button>
                  <button
                    onClick={exportToExcel}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left border-t border-border/50"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-success" />
                    <div>
                      <p className="text-sm font-medium text-foreground">Export Excel</p>
                      <p className="text-xs text-muted-foreground">CSV spreadsheet</p>
                    </div>
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left border-t border-border/50"
                  >
                    <Printer className="w-4 h-4 text-warning" />
                    <div>
                      <p className="text-sm font-medium text-foreground">Print</p>
                      <p className="text-xs text-muted-foreground">Direct print</p>
                    </div>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col lg:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search students..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 bg-muted/50 border-border/50"
            />
          </div>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
          >
            <option value="">All Branches</option>
            {BRANCH_OPTIONS.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.shortName}</option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
          >
            <option value="">All Years</option>
            {YEAR_OPTIONS.map((year) => (
              <option key={year.id} value={year.id}>{year.name}</option>
            ))}
          </select>
          <select
            value={attendanceFilter}
            onChange={(e) => setAttendanceFilter(e.target.value)}
            className="h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
          >
            <option value="">All Students</option>
            <option value="excellent">Excellent (≥90%)</option>
            <option value="good">Good (75-89%)</option>
            <option value="poor">Poor (&lt;75%)</option>
          </select>
        </div>

        {/* Students List */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <GraduationCap className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">No students found</p>
            <p className="text-sm">Approve registration requests to add students</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border/50">
                  <th className="text-left py-3 px-4 text-muted-foreground font-medium text-sm">Student</th>
                  <th className="text-left py-3 px-4 text-muted-foreground font-medium text-sm">Roll No.</th>
                  <th className="text-left py-3 px-4 text-muted-foreground font-medium text-sm">Branch</th>
                  <th className="text-left py-3 px-4 text-muted-foreground font-medium text-sm">Year</th>
                  <th className="text-left py-3 px-4 text-muted-foreground font-medium text-sm">Attendance</th>
                  <th className="text-right py-3 px-4 text-muted-foreground font-medium text-sm">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => (
                  <tr key={student.uid} className="border-b border-border/30 hover:bg-muted/20">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        {student.photoURL ? (
                          <img src={student.photoURL} alt={student.name} className="w-10 h-10 rounded-lg object-cover" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                            <User className="w-5 h-5 text-muted-foreground" />
                          </div>
                        )}
                        <div>
                          <p className="font-medium text-foreground">{student.name}</p>
                          <p className="text-xs text-muted-foreground">{student.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-foreground">{student.rollNumber}</td>
                    <td className="py-3 px-4 text-foreground">{student.branch}</td>
                    <td className="py-3 px-4 text-foreground">{student.year}</td>
                    <td className="py-3 px-4">
                      <span className={`px-3 py-1 rounded-full text-sm font-medium ${getAttendanceColor(studentAttendance[student.uid] || 0)}`}>
                        {studentAttendance[student.uid] || 0}%
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setSelectedStudent(student)}>
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => handleRemoveStudent(student)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 text-sm text-muted-foreground">
          Showing {filteredStudents.length} of {students.length} students
        </div>
      </div>

      {/* Student Detail Modal */}
      <AnimatePresence>
        {selectedStudent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setSelectedStudent(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-card rounded-2xl p-6 max-w-lg w-full"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-foreground">Student Details</h3>
                <button onClick={() => setSelectedStudent(null)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="text-center mb-6">
                {selectedStudent.photoURL ? (
                  <img src={selectedStudent.photoURL} alt={selectedStudent.name} className="w-24 h-24 rounded-2xl object-cover mx-auto border-4 border-primary/30" />
                ) : (
                  <div className="w-24 h-24 rounded-2xl bg-muted flex items-center justify-center mx-auto">
                    <User className="w-12 h-12 text-muted-foreground" />
                  </div>
                )}
                <h4 className="text-lg font-bold text-foreground mt-4">{selectedStudent.name}</h4>
                <p className="text-muted-foreground">{selectedStudent.email}</p>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Roll Number</span>
                  <span className="text-foreground font-medium">{selectedStudent.rollNumber}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Branch</span>
                  <span className="text-foreground font-medium">{branchNames[selectedStudent.branch] || selectedStudent.branch}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Year</span>
                  <span className="text-foreground font-medium">{selectedStudent.year}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Parent Email</span>
                  <span className="text-foreground font-medium">{selectedStudent.parentEmail}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Attendance</span>
                  <span className={`px-3 py-1 rounded-full text-sm font-medium ${getAttendanceColor(studentAttendance[selectedStudent.uid] || 0)}`}>
                    {studentAttendance[selectedStudent.uid] || 0}%
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-muted-foreground">Enrolled On</span>
                  <span className="text-foreground font-medium">
                    {new Date(selectedStudent.approvedAt || selectedStudent.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default StudentsTab;