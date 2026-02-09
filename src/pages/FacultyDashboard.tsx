import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen, LogOut, Plus, Play, Square, Users, Clock, Calendar,
  Filter, Search, Download, FileText, FileSpreadsheet, Menu, X,
  ChevronLeft, ChevronRight, Eye, UserCheck, UserX, RefreshCw,
  BarChart3, Percent, Hash, CheckCircle, AlertTriangle, Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dbGet, dbSet, dbPush, dbUpdate, dbListen } from '@/lib/firebase';
import { toast } from 'sonner';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { BRANCH_OPTIONS, YEAR_OPTIONS, ATTENDANCE_THRESHOLD, SESSION_DURATION_OPTIONS } from '@/lib/sharedConstants';
import { sendSessionEndedSummaryEmail, sendAbsentStudentEmail, StudentData, SessionData } from '@/lib/enterpriseEmail';

interface FacultySession {
  id: string;
  subject: string;
  branch: string;
  year: string;
  date: string;
  startTime: string;
  endTime: string;
  duration: number;
  status: 'active' | 'ended';
  currentQRNumber?: string;
  facultyId: string;
  facultyEmail?: string;
  facultyName?: string;
  createdAt: number;
  expiresAt: number;
  endedAt?: number;
  autoEnded?: boolean;
  attendees?: Record<string, any>;
  totalStudents?: number;
  presentCount?: number;
}

interface EligibleStudent {
  id: string;
  name: string;
  roll: string;
  email: string;
  branch: string;
  year: string;
  parentEmail?: string;
  attended?: boolean;
  markedAt?: number;
  verificationMethod?: string;
}

// Store session end timers
const facultySessionTimers = new Map<string, NodeJS.Timeout>();

const FacultyDashboard = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'sessions' | 'history' | 'reports'>('sessions');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  
  // Faculty info from session
  const [facultyId, setFacultyId] = useState('');
  const [facultyName, setFacultyName] = useState('');
  const [facultyEmail, setFacultyEmail] = useState('');
  
  // Sessions
  const [sessions, setSessions] = useState<FacultySession[]>([]);
  const [activeSession, setActiveSession] = useState<FacultySession | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showStudentsModal, setShowStudentsModal] = useState(false);
  const [selectedSession, setSelectedSession] = useState<FacultySession | null>(null);
  const [eligibleStudents, setEligibleStudents] = useState<EligibleStudent[]>([]);
  
  // QR Code
  const [qrNumber, setQrNumber] = useState('000000');
  const [countdown, setCountdown] = useState(5);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const qrIntervalRef = useRef<NodeJS.Timeout | null>(null);
  
  // New Session Form - Subject is manually entered and auto-capitalized
  const [newSession, setNewSession] = useState({
    subject: '',
    branch: '',
    year: '',
    duration: 60
  });
  
  // Filters
  const [filterSubject, setFilterSubject] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [filterAttendanceBelow, setFilterAttendanceBelow] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  
  // Dynamic subjects list (grows from created sessions)
  const [dynamicSubjects, setDynamicSubjects] = useState<string[]>([]);
  
  // Manual marking
  const [manualMarkingStudent, setManualMarkingStudent] = useState<string | null>(null);

  // Check auth on mount
  useEffect(() => {
    const fId = sessionStorage.getItem('facultyId');
    const fEmail = sessionStorage.getItem('facultyEmail');
    const fName = sessionStorage.getItem('facultyName');
    const role = sessionStorage.getItem('userRole');
    
    if (!fId || role !== 'faculty') {
      toast.error('Please login as faculty');
      navigate('/faculty-auth');
      return;
    }
    
    setFacultyId(fId);
    setFacultyEmail(fEmail || '');
    setFacultyName(fName || 'Faculty');
    
    // Load faculty sessions
    loadSessions(fId);
  }, [navigate]);

  const loadSessions = (fId: string) => {
    const unsubscribe = dbListen('attendance_sessions', (data) => {
      if (data) {
        // Filter to ONLY this faculty's sessions
        const facultySessions = Object.entries(data)
          .map(([id, session]: [string, any]) => ({ id, ...session }))
          .filter((s) => s.facultyId === fId)
          .sort((a, b) => b.createdAt - a.createdAt);
        
        setSessions(facultySessions);
        
        // Build dynamic subject list from sessions
        const subjects = new Set<string>();
        facultySessions.forEach(s => {
          if (s.subject) subjects.add(s.subject.toUpperCase());
        });
        setDynamicSubjects(Array.from(subjects).sort());
        
        // Check for active session
        const active = facultySessions.find(s => s.status === 'active');
        if (active) {
          setActiveSession(active);
          
          // Setup auto-end timer
          if (!facultySessionTimers.has(active.id) && active.expiresAt) {
            const timeUntilEnd = active.expiresAt - Date.now();
            if (timeUntilEnd > 0) {
              const timer = setTimeout(() => autoEndSession(active.id), timeUntilEnd);
              facultySessionTimers.set(active.id, timer);
            } else if (active.status === 'active') {
              autoEndSession(active.id);
            }
          }
          
          if (!qrIntervalRef.current) {
            startQRRefresh(active.id);
          }
        } else {
          setActiveSession(null);
          stopQRRefresh();
        }
      } else {
        setSessions([]);
        setActiveSession(null);
      }
      setLoading(false);
    });
    
    return () => {
      unsubscribe();
      stopQRRefresh();
      facultySessionTimers.forEach(t => clearTimeout(t));
      facultySessionTimers.clear();
    };
  };

  // Auto-end session
  const autoEndSession = useCallback(async (sessionId: string) => {
    try {
      console.log(`⏰ Faculty auto-ending session: ${sessionId}`);
      
      const sessionSnapshot = await dbGet(`attendance_sessions/${sessionId}`);
      if (!sessionSnapshot || sessionSnapshot.status !== 'active') return;
      
      const sessionData = sessionSnapshot as FacultySession;
      
      // Get students and process attendance
      const studentsData = await dbGet('students');
      const presentStudents: StudentData[] = [];
      const absentStudents: StudentData[] = [];
      
      if (studentsData) {
        Object.entries(studentsData).forEach(([id, student]: [string, any]) => {
          // Check status === 'approved' (not boolean approved)
          const isApproved = student.status === 'approved' || student.approved === true;
          if (student.branch === sessionData.branch && 
              student.year === sessionData.year && 
              isApproved) {
            
            const attended = sessionData.attendees && sessionData.attendees[id];
            const studentInfo: StudentData = {
              name: student.name,
              roll: student.rollNumber || student.roll,
              email: student.email,
              branch: student.branch,
              year: student.year,
              parentEmail: student.parentEmail,
              totalSessions: student.totalSessions || 0,
              attendedSessions: student.attendedSessions || 0,
              attendancePercentage: student.attendancePercentage || 0
            };
            
            if (attended) {
              presentStudents.push(studentInfo);
            } else {
              absentStudents.push(studentInfo);
              
              // Update absent student stats
              const newTotal = (student.totalSessions || 0) + 1;
              const newAttended = student.attendedSessions || 0;
              const newPercentage = Math.round((newAttended / newTotal) * 100);
              
              dbUpdate(`students/${id}`, {
                totalSessions: newTotal,
                attendancePercentage: newPercentage,
                lastSessionAttendance: 'absent',
                lastSessionDate: Date.now(),
                lastSessionSubject: sessionData.subject
              });
              
              // Send absent email if below threshold
              if (newPercentage < ATTENDANCE_THRESHOLD && student.parentEmail) {
                sendAbsentStudentEmail(
                  { ...studentInfo, totalSessions: newTotal, attendedSessions: newAttended, attendancePercentage: newPercentage },
                  {
                    id: sessionId,
                    subject: sessionData.subject,
                    branch: sessionData.branch,
                    year: sessionData.year,
                    duration: sessionData.duration,
                    presentCount: presentStudents.length,
                    totalStudents: presentStudents.length + absentStudents.length,
                    adminEmail: sessionData.facultyEmail || '',
                    createdAt: sessionData.createdAt,
                    endedAt: Date.now()
                  },
                  newPercentage
                );
              }
            }
          }
        });
      }
      
      // Update session
      await dbUpdate(`attendance_sessions/${sessionId}`, {
        status: 'ended',
        endedAt: Date.now(),
        autoEnded: true,
        presentCount: presentStudents.length,
        totalStudents: presentStudents.length + absentStudents.length
      });
      
      // Send summary email
      if (sessionData.facultyEmail) {
        sendSessionEndedSummaryEmail(
          {
            id: sessionId,
            subject: sessionData.subject,
            branch: sessionData.branch,
            year: sessionData.year,
            duration: sessionData.duration,
            presentCount: presentStudents.length,
            totalStudents: presentStudents.length + absentStudents.length,
            adminEmail: sessionData.facultyEmail,
            createdAt: sessionData.createdAt,
            endedAt: Date.now()
          },
          presentStudents,
          absentStudents
        );
      }
      
      facultySessionTimers.delete(sessionId);
      toast.success(`Session auto-ended. ${presentStudents.length}/${presentStudents.length + absentStudents.length} attended.`);
    } catch (error) {
      console.error('Auto-end session error:', error);
    }
  }, []);

  // QR Code handling
  const generateQRCode = async (number: string) => {
    if (qrCanvasRef.current) {
      try {
        await QRCode.toCanvas(qrCanvasRef.current, number, {
          width: 250,
          margin: 2,
          color: { dark: '#7c3aed', light: '#ffffff' }
        });
      } catch (error) {
        console.error('QR generation error:', error);
      }
    }
  };

  const startQRRefresh = (sessionId: string) => {
    if (qrIntervalRef.current) clearInterval(qrIntervalRef.current);
    
    let count = 5;
    const generateNew = async () => {
      const newNumber = String(Math.floor(Math.random() * 900000) + 100000);
      setQrNumber(newNumber);
      await generateQRCode(newNumber);
      await dbUpdate(`attendance_sessions/${sessionId}`, {
        currentQRNumber: newNumber,
        lastQRUpdate: Date.now()
      });
    };
    
    generateNew();
    
    qrIntervalRef.current = setInterval(() => {
      count--;
      setCountdown(count);
      if (count <= 0) {
        count = 5;
        generateNew();
      }
    }, 1000);
  };

  const stopQRRefresh = () => {
    if (qrIntervalRef.current) {
      clearInterval(qrIntervalRef.current);
      qrIntervalRef.current = null;
    }
  };

  // Create session - Subject is manually entered and auto-capitalized
  const handleCreateSession = async () => {
    if (!newSession.subject.trim() || !newSession.branch || !newSession.year) {
      toast.error('Please fill all fields');
      return;
    }
    
    try {
      const now = new Date();
      const endTime = new Date(now.getTime() + newSession.duration * 60000);
      const expiresAt = now.getTime() + newSession.duration * 60000;
      
      // Auto-capitalize subject
      const subjectName = newSession.subject.trim().toUpperCase();
      
      const sessionData = {
        subject: subjectName,
        branch: newSession.branch,
        year: newSession.year,
        date: now.toISOString().split('T')[0],
        startTime: now.toTimeString().slice(0, 5),
        endTime: endTime.toTimeString().slice(0, 5),
        duration: newSession.duration,
        status: 'active',
        facultyId: facultyId,
        facultyEmail: facultyEmail,
        facultyName: facultyName,
        createdAt: Date.now(),
        expiresAt: expiresAt,
        attendees: {},
        currentQRNumber: String(Math.floor(Math.random() * 900000) + 100000),
        sessionKey: `faculty_session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      };
      
      // Count eligible students
      const studentsData = await dbGet('students');
      let eligibleCount = 0;
      
      if (studentsData) {
        Object.entries(studentsData).forEach(([id, student]: [string, any]) => {
          // Check status === 'approved' (not boolean approved)
          const isApproved = student.status === 'approved' || student.approved === true;
          if (student.branch === newSession.branch && 
              student.year === newSession.year && 
              isApproved) {
            eligibleCount++;
          }
        });
      }
      
      const fullSessionData = {
        ...sessionData,
        totalStudents: eligibleCount,
        presentCount: 0
      };
      
      const sessionId = await dbPush('attendance_sessions', fullSessionData);
      
      // Setup auto-end timer
      const timer = setTimeout(() => autoEndSession(sessionId!), newSession.duration * 60000);
      facultySessionTimers.set(sessionId!, timer);
      
      setActiveSession({ id: sessionId!, ...fullSessionData } as FacultySession);
      startQRRefresh(sessionId!);
      
      setShowCreateModal(false);
      setNewSession({ subject: '', branch: '', year: '', duration: 60 });
      toast.success(`Session created! ${eligibleCount} students eligible. Auto-ends in ${newSession.duration} minutes.`);
    } catch (error) {
      console.error('Create session error:', error);
      toast.error('Failed to create session');
    }
  };

  // End session manually
  const handleEndSession = async () => {
    if (!activeSession) return;
    
    try {
      stopQRRefresh();
      
      if (facultySessionTimers.has(activeSession.id)) {
        clearTimeout(facultySessionTimers.get(activeSession.id));
        facultySessionTimers.delete(activeSession.id);
      }
      
      await autoEndSession(activeSession.id);
      setActiveSession(null);
    } catch (error) {
      console.error('End session error:', error);
      toast.error('Failed to end session');
    }
  };

  // Load eligible students for a session
  const loadEligibleStudents = async (session: FacultySession) => {
    try {
      const studentsData = await dbGet('students');
      if (!studentsData) {
        setEligibleStudents([]);
        return;
      }
      
      const students: EligibleStudent[] = [];
      Object.entries(studentsData).forEach(([id, student]: [string, any]) => {
        // Check status === 'approved' (not boolean approved)
        const isApproved = student.status === 'approved' || student.approved === true;
        if (student.branch === session.branch && 
            student.year === session.year && 
            isApproved) {
          const attended = session.attendees && session.attendees[id];
          students.push({
            id,
            name: student.name,
            roll: student.rollNumber || student.roll,
            email: student.email,
            branch: student.branch,
            year: student.year,
            parentEmail: student.parentEmail,
            attended: !!attended,
            markedAt: attended?.markedAt,
            verificationMethod: attended?.verificationMethod
          });
        }
      });
      
      setEligibleStudents(students.sort((a, b) => a.roll.localeCompare(b.roll)));
    } catch (error) {
      console.error('Load students error:', error);
      toast.error('Failed to load students');
    }
  };

  // Manual attendance marking
  const handleManualMark = async (studentId: string, student: EligibleStudent) => {
    if (!selectedSession || selectedSession.status !== 'active') {
      toast.error('Session is not active');
      return;
    }
    
    setManualMarkingStudent(studentId);
    try {
      const attendanceRecord = {
        studentId,
        studentName: student.name,
        rollNumber: student.roll,
        markedAt: Date.now(),
        verificationMethod: 'manual',
        markedBy: facultyName,
        markedByRole: 'faculty',
        facultyId: facultyId
      };
      
      await dbSet(`attendance_sessions/${selectedSession.id}/attendees/${studentId}`, attendanceRecord);
      
      // Update student stats
      const studentData = await dbGet(`students/${studentId}`);
      if (studentData) {
        const newTotal = (studentData.totalSessions || 0) + 1;
        const newAttended = (studentData.attendedSessions || 0) + 1;
        const newPercentage = Math.round((newAttended / newTotal) * 100);
        
        await dbUpdate(`students/${studentId}`, {
          totalSessions: newTotal,
          attendedSessions: newAttended,
          attendancePercentage: newPercentage,
          lastSessionAttendance: 'present',
          lastSessionDate: Date.now(),
          lastSessionSubject: selectedSession.subject
        });
      }
      
      // Update session present count
      await dbUpdate(`attendance_sessions/${selectedSession.id}`, {
        presentCount: (selectedSession.presentCount || 0) + 1
      });
      
      // Reload students
      await loadEligibleStudents({ ...selectedSession, attendees: { ...selectedSession.attendees, [studentId]: attendanceRecord } });
      
      toast.success(`Marked ${student.name} as present (Manual)`);
    } catch (error) {
      console.error('Manual mark error:', error);
      toast.error('Failed to mark attendance');
    } finally {
      setManualMarkingStudent(null);
    }
  };

  // Filter sessions
  const filteredSessions = useMemo(() => {
    return sessions.filter(session => {
      if (filterSubject && session.subject !== filterSubject) return false;
      if (filterBranch && session.branch !== filterBranch) return false;
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        if (!session.subject.toLowerCase().includes(query) &&
            !session.branch.toLowerCase().includes(query)) return false;
      }
      return true;
    });
  }, [sessions, filterSubject, filterBranch, searchQuery]);

  const [studentsIndex, setStudentsIndex] = useState<Record<string, any> | null>(null);
  const [loadingReports, setLoadingReports] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (activeTab !== 'reports' || studentsIndex) return;
      setLoadingReports(true);
      try {
        const data = await dbGet('students');
        setStudentsIndex(data || {});
      } catch (e) {
        setStudentsIndex({});
      } finally {
        setLoadingReports(false);
      }
    };
    load();
  }, [activeTab, studentsIndex]);

  const reportRows = useMemo(() => {
    const st = studentsIndex || {};

    const filtered = sessions.filter((s) => {
      if (filterSubject && s.subject !== filterSubject) return false;
      if (filterBranch && s.branch !== filterBranch) return false;
      return true;
    });

    if (filtered.length === 0) return [] as Array<{ studentId: string; studentName: string; branch: string; subject: string; attendancePercentage: number; sessionCount: number }>;

    const combos = new Set<string>();
    filtered.forEach((s) => combos.add(`${s.branch}||${s.year}`));

    const stats = new Map<string, { total: number; attended: number }>();

    filtered.forEach((session) => {
      const attendees = (session as any).attendees || {};

      Object.entries(st).forEach(([id, student]: [string, any]) => {
        // Check status === 'approved' (not boolean approved)
        const isApproved = student?.status === 'approved' || student?.approved === true;
        if (!isApproved) return;
        if (!combos.has(`${student.branch}||${student.year}`)) return;
        if (student.branch !== session.branch || student.year !== session.year) return;

        const cur = stats.get(id) || { total: 0, attended: 0 };
        cur.total += 1;
        if (attendees && attendees[id]) cur.attended += 1;
        stats.set(id, cur);
      });
    });

    const subjectLabel = filterSubject ? filterSubject : 'ALL';

    const rows = Array.from(stats.entries()).map(([id, s]) => {
      const student = (st as any)[id] || {};
      const pct = s.total > 0 ? Math.round((s.attended / s.total) * 100) : 0;
      return {
        studentId: student.rollNumber || student.roll || id,
        studentName: student.name || 'Unknown',
        branch: student.branch || '',
        subject: subjectLabel,
        attendancePercentage: pct,
        sessionCount: s.total
      };
    });

    let out = rows;
    if (filterAttendanceBelow) {
      const t = parseInt(filterAttendanceBelow);
      if (!Number.isNaN(t)) out = out.filter((r) => r.attendancePercentage < t);
    }

    return out.sort((a, b) => a.studentId.localeCompare(b.studentId));
  }, [sessions, studentsIndex, filterSubject, filterBranch, filterAttendanceBelow]);

  const exportToPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFillColor(124, 58, 237);
    doc.rect(0, 0, pageWidth, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text('Faculty Attendance Report', pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(12);
    doc.text(`Faculty: ${facultyName}`, pageWidth / 2, 32, { align: 'center' });

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`, 14, 52);
    doc.text(`Records: ${reportRows.length}`, 14, 59);

    autoTable(doc, {
      startY: 70,
      head: [['Student ID', 'Student Name', 'Branch', 'Subject', 'Attendance %', 'Session Count']],
      body: reportRows.map((r) => [r.studentId, r.studentName, r.branch, r.subject, `${r.attendancePercentage}%`, r.sessionCount]),
      theme: 'striped',
      headStyles: { fillColor: [124, 58, 237] }
    });

    doc.save(`faculty_attendance_${new Date().toISOString().split('T')[0]}.pdf`);
    toast.success('PDF exported!');
  };

  const exportToExcel = () => {
    const data = reportRows.map((r) => ({
      'Student ID': r.studentId,
      'Student Name': r.studentName,
      Branch: r.branch,
      Subject: r.subject,
      'Attendance Percentage': r.attendancePercentage,
      'Session Count': r.sessionCount
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `faculty_attendance_${new Date().toISOString().split('T')[0]}.xlsx`);
    toast.success('Excel exported!');
  };

  const handleLogout = () => {
    sessionStorage.removeItem('facultyId');
    sessionStorage.removeItem('facultyEmail');
    sessionStorage.removeItem('facultyName');
    sessionStorage.removeItem('userRole');
    stopQRRefresh();
    toast.success('Logged out successfully');
    navigate('/');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-secondary/30 border-t-secondary rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card/95 backdrop-blur-xl border-b border-border/50 sticky top-0 z-50">
        <div className="container mx-auto px-4 lg:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-secondary to-primary rounded-xl flex items-center justify-center shadow-lg">
                <BookOpen className="w-5 h-5 text-white" />
              </div>
              <div className="hidden sm:block">
                <h1 className="text-lg font-bold text-foreground">Faculty Portal</h1>
                <span className="text-xs text-muted-foreground">{facultyName}</span>
              </div>
            </div>
            
            {/* Desktop Nav */}
            <div className="hidden lg:flex items-center gap-4">
              {['sessions', 'history', 'reports'].map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab as any)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    activeTab === tab
                      ? 'bg-secondary/10 text-secondary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
            
            <div className="flex items-center gap-3">
              {activeSession && (
                <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-success/10 rounded-full">
                  <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
                  <span className="text-sm font-medium text-success">Live Session</span>
                </div>
              )}
              
              <Button
                variant="ghost"
                onClick={handleLogout}
                className="text-muted-foreground hover:text-destructive"
              >
                <LogOut className="w-5 h-5" />
              </Button>
              
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 hover:bg-muted/50 rounded-lg"
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>
        
        {/* Mobile Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden border-t border-border/50 bg-card"
            >
              <div className="p-4 space-y-2">
                {['sessions', 'history', 'reports'].map(tab => (
                  <button
                    key={tab}
                    onClick={() => { setActiveTab(tab as any); setMobileMenuOpen(false); }}
                    className={`w-full px-4 py-3 rounded-lg text-left font-medium transition-colors ${
                      activeTab === tab
                        ? 'bg-secondary/10 text-secondary'
                        : 'text-muted-foreground hover:bg-muted/50'
                    }`}
                  >
                    {tab.charAt(0).toUpperCase() + tab.slice(1)}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 lg:px-6 py-6">
        {/* Active Session Panel */}
        {activeSession && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass rounded-2xl p-6 mb-6 border-2 border-success/30"
          >
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-3 h-3 bg-success rounded-full animate-pulse" />
                  <span className="text-success font-semibold">LIVE SESSION</span>
                </div>
                <h3 className="text-2xl font-bold text-foreground">{activeSession.subject}</h3>
                <p className="text-muted-foreground">
                  {activeSession.branch} • {activeSession.year} • {activeSession.duration} minutes
                </p>
              </div>
              
              <div className="flex flex-col items-center gap-3">
                <canvas ref={qrCanvasRef} className="rounded-xl shadow-lg" />
                <div className="flex items-center gap-2">
                  <Hash className="w-5 h-5 text-secondary" />
                  <span className="font-mono text-2xl font-bold text-foreground">{qrNumber}</span>
                  <div className="w-8 h-8 rounded-full bg-secondary/10 flex items-center justify-center">
                    <span className="text-secondary font-bold">{countdown}</span>
                  </div>
                </div>
              </div>
              
              <div className="flex flex-col gap-3">
                <Button
                  onClick={() => { setSelectedSession(activeSession); loadEligibleStudents(activeSession); setShowStudentsModal(true); }}
                  variant="outline"
                >
                  <Users className="w-4 h-4 mr-2" />
                  View Students ({activeSession.presentCount || 0}/{activeSession.totalStudents || 0})
                </Button>
                <Button
                  onClick={handleEndSession}
                  variant="destructive"
                >
                  <Square className="w-4 h-4 mr-2" />
                  End Session
                </Button>
              </div>
            </div>
          </motion.div>
        )}

        {/* Sessions Tab */}
        {activeTab === 'sessions' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h2 className="text-xl font-bold text-foreground">Session Management</h2>
                <p className="text-muted-foreground text-sm">Create and manage attendance sessions</p>
              </div>
              
              {!activeSession && (
                <Button onClick={() => setShowCreateModal(true)} className="bg-gradient-to-r from-secondary to-primary">
                  <Plus className="w-4 h-4 mr-2" />
                  Create Session
                </Button>
              )}
            </div>
            
            {/* Filters */}
            <div className="glass rounded-xl p-4">
              <div className="flex flex-wrap gap-4">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search sessions..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 bg-muted/50"
                  />
                </div>
                <select
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground min-w-[150px]"
                >
                  <option value="">All Subjects</option>
                  {dynamicSubjects.map(sub => (
                    <option key={sub} value={sub}>{sub}</option>
                  ))}
                </select>
                <select
                  value={filterBranch}
                  onChange={(e) => setFilterBranch(e.target.value)}
                  className="h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground min-w-[150px]"
                >
                  <option value="">All Branches</option>
                  {BRANCH_OPTIONS.map(b => (
                    <option key={b.id} value={b.id}>{b.shortName}</option>
                  ))}
                </select>
              </div>
            </div>
            
            {/* Session List */}
            <div className="grid gap-4">
              {filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Calendar className="w-16 h-16 mx-auto mb-4 opacity-50" />
                  <p className="text-lg font-medium">No sessions found</p>
                  <p className="text-sm">Create a new session to get started</p>
                </div>
              ) : (
                filteredSessions.slice(0, 10).map(session => (
                  <motion.div
                    key={session.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className={`glass rounded-xl p-4 border ${
                      session.status === 'active' ? 'border-success/30' : 'border-border/50'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-bold text-foreground">{session.subject}</h4>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            session.status === 'active'
                              ? 'bg-success/10 text-success'
                              : 'bg-muted text-muted-foreground'
                          }`}>
                            {session.status}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {session.branch} • {session.year} • {session.date} • {session.startTime} - {session.endTime}
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <p className="text-lg font-bold text-foreground">{session.presentCount || 0}/{session.totalStudents || 0}</p>
                          <p className="text-xs text-muted-foreground">Attendance</p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => { setSelectedSession(session); loadEligibleStudents(session); setShowStudentsModal(true); }}
                        >
                          <Eye className="w-4 h-4 mr-1" />
                          View
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </div>
        )}

        {/* History Tab */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold text-foreground">Session History</h2>
            <div className="glass rounded-xl overflow-hidden">
              <table className="w-full">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Subject</th>
                    <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Branch</th>
                    <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Year</th>
                    <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Date</th>
                    <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Attendance</th>
                    <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.filter(s => s.status === 'ended').map(session => (
                    <tr key={session.id} className="border-t border-border/30 hover:bg-muted/20">
                      <td className="py-3 px-4 font-medium text-foreground">{session.subject}</td>
                      <td className="py-3 px-4 text-foreground">{session.branch}</td>
                      <td className="py-3 px-4 text-foreground">{session.year}</td>
                      <td className="py-3 px-4 text-foreground">{session.date}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          ((session.presentCount || 0) / (session.totalStudents || 1)) * 100 >= ATTENDANCE_THRESHOLD
                            ? 'bg-success/10 text-success'
                            : 'bg-destructive/10 text-destructive'
                        }`}>
                          {session.presentCount || 0}/{session.totalStudents || 0}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-muted-foreground text-sm">
                          {session.autoEnded ? 'Auto-ended' : 'Manual'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Reports Tab */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-foreground">Reports & Export</h2>
                <p className="text-sm text-muted-foreground">Preview filtered attendance before exporting</p>
              </div>
              <div className="flex gap-3">
                <Button onClick={exportToPDF} variant="outline" disabled={loadingReports}>
                  <FileText className="w-4 h-4 mr-2" />
                  Export PDF
                </Button>
                <Button onClick={exportToExcel} variant="outline" disabled={loadingReports}>
                  <FileSpreadsheet className="w-4 h-4 mr-2" />
                  Export Excel
                </Button>
              </div>
            </div>

            <div className="glass rounded-xl p-4">
              <div className="flex flex-wrap gap-4 items-center">
                <select
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground min-w-[180px]"
                >
                  <option value="">All Subjects</option>
                  {dynamicSubjects.map((sub) => (
                    <option key={sub} value={sub}>{sub}</option>
                  ))}
                </select>
                <select
                  value={filterBranch}
                  onChange={(e) => setFilterBranch(e.target.value)}
                  className="h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground min-w-[180px]"
                >
                  <option value="">All Branches</option>
                  {BRANCH_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>{b.shortName}</option>
                  ))}
                </select>
                <Input
                  type="number"
                  placeholder="Attendance < %"
                  value={filterAttendanceBelow}
                  onChange={(e) => setFilterAttendanceBelow(e.target.value)}
                  className="h-10 bg-muted/50 border-border/50 w-[160px]"
                />
                {loadingReports && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading students...
                  </div>
                )}
              </div>
            </div>

            <div className="glass rounded-xl overflow-hidden border border-border/50">
              <div className="p-4 border-b border-border/50 flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Records: <span className="text-foreground font-medium">{reportRows.length}</span></p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Student ID</th>
                      <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Student Name</th>
                      <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Branch</th>
                      <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Subject</th>
                      <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Attendance %</th>
                      <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Session Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-muted-foreground">
                          No records for the current filters
                        </td>
                      </tr>
                    ) : (
                      reportRows.slice(0, 200).map((r) => (
                        <tr key={`${r.studentId}-${r.branch}`} className="border-t border-border/30 hover:bg-muted/20">
                          <td className="py-3 px-4 font-medium text-foreground">{r.studentId}</td>
                          <td className="py-3 px-4 text-foreground">{r.studentName}</td>
                          <td className="py-3 px-4 text-foreground">{r.branch}</td>
                          <td className="py-3 px-4 text-foreground">{r.subject}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                              r.attendancePercentage >= ATTENDANCE_THRESHOLD
                                ? 'bg-success/10 text-success'
                                : 'bg-destructive/10 text-destructive'
                            }`}>
                              {r.attendancePercentage}%
                            </span>
                          </td>
                          <td className="py-3 px-4 text-foreground">{r.sessionCount}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Create Session Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowCreateModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-card rounded-2xl p-6 w-full max-w-md border border-border shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-foreground mb-4">Create New Session</h3>
              
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">
                    Subject Name (will be auto-capitalized)
                  </label>
                  <Input
                    placeholder="Enter subject name"
                    value={newSession.subject}
                    onChange={(e) => setNewSession({ ...newSession, subject: e.target.value })}
                    className="bg-muted/50"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Branch</label>
                  <select
                    value={newSession.branch}
                    onChange={(e) => setNewSession({ ...newSession, branch: e.target.value })}
                    className="w-full h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground"
                  >
                    <option value="">Select Branch</option>
                    {BRANCH_OPTIONS.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Year</label>
                  <select
                    value={newSession.year}
                    onChange={(e) => setNewSession({ ...newSession, year: e.target.value })}
                    className="w-full h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground"
                  >
                    <option value="">Select Year</option>
                    {YEAR_OPTIONS.map(y => (
                      <option key={y.id} value={y.id}>{y.name}</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-foreground mb-1 block">Duration</label>
                  <select
                    value={newSession.duration}
                    onChange={(e) => setNewSession({ ...newSession, duration: parseInt(e.target.value) })}
                    className="w-full h-10 px-3 bg-muted/50 border border-border rounded-md text-foreground"
                  >
                    {SESSION_DURATION_OPTIONS.map(d => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              
              <div className="flex gap-3 mt-6">
                <Button variant="outline" onClick={() => setShowCreateModal(false)} className="flex-1">
                  Cancel
                </Button>
                <Button onClick={handleCreateSession} className="flex-1 bg-gradient-to-r from-secondary to-primary">
                  <Play className="w-4 h-4 mr-2" />
                  Start Session
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Students Modal */}
      <AnimatePresence>
        {showStudentsModal && selectedSession && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowStudentsModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-card rounded-2xl w-full max-w-2xl max-h-[80vh] overflow-hidden border border-border shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 border-b border-border flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-foreground">{selectedSession.subject}</h3>
                  <p className="text-sm text-muted-foreground">
                    {selectedSession.branch} • {selectedSession.year}
                  </p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setShowStudentsModal(false)}>
                  <X className="w-5 h-5" />
                </Button>
              </div>
              
              <div className="p-4 max-h-[60vh] overflow-y-auto">
                {eligibleStudents.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">No eligible students found</p>
                ) : (
                  <div className="space-y-2">
                    {eligibleStudents.map(student => (
                      <div
                        key={student.id}
                        className={`flex items-center justify-between p-3 rounded-lg border ${
                          student.attended
                            ? 'bg-success/5 border-success/30'
                            : 'bg-muted/30 border-border/50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {student.attended ? (
                            <CheckCircle className="w-5 h-5 text-success" />
                          ) : (
                            <UserX className="w-5 h-5 text-muted-foreground" />
                          )}
                          <div>
                            <p className="font-medium text-foreground">{student.name}</p>
                            <p className="text-xs text-muted-foreground">{student.roll}</p>
                          </div>
                        </div>
                        
                        {student.attended ? (
                          <span className="text-xs text-success">
                            {student.verificationMethod === 'manual' ? 'Manual' : 'Verified'}
                          </span>
                        ) : selectedSession.status === 'active' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleManualMark(student.id, student)}
                            disabled={manualMarkingStudent === student.id}
                          >
                            {manualMarkingStudent === student.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <UserCheck className="w-4 h-4 mr-1" />
                                Mark Present
                              </>
                            )}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Absent</span>
                        )}
                      </div>
                    ))}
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

export default FacultyDashboard;
