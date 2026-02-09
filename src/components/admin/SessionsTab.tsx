import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  CalendarCheck, Plus, Play, Square, QrCode, Users, Clock, 
  ChevronLeft, ChevronRight, Eye, Trash2, X, RefreshCw,
  UserCheck, UserX, Mail, AlertTriangle, CheckCircle, Hash,
  Filter, BookOpen
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dbListen, dbSet, dbUpdate, dbPush, dbGet, dbRemove } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import QRCode from 'qrcode';
import { sendSessionEndedSummaryEmail, sendAbsentStudentEmail, StudentData, SessionData } from '@/lib/enterpriseEmail';
import { BRANCH_SUBJECTS, getSubjectsForBranch, getAllBranches, Subject } from '@/lib/branchSubjects';
import { BRANCH_OPTIONS, YEAR_OPTIONS } from '@/lib/sharedConstants';

interface Session {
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
  adminId: string;
  adminEmail?: string;
  createdAt: number;
  expiresAt: number;
  endedAt?: number;
  autoEnded?: boolean;
  attendees?: Record<string, any>;
  eligibleStudentIds?: string[];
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

// Store session end timers globally
const sessionEndTimers = new Map<string, NodeJS.Timeout>();

const SessionsTab: React.FC = () => {
  const { user, userData } = useAuth();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showStudentsModal, setShowStudentsModal] = useState(false);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [eligibleStudents, setEligibleStudents] = useState<EligibleStudent[]>([]);
  const [qrNumber, setQrNumber] = useState<string>('000000');
  const [countdown, setCountdown] = useState(5);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const qrIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [manualMarkingStudent, setManualMarkingStudent] = useState<string | null>(null);
  const [activeSessionStudentCount, setActiveSessionStudentCount] = useState<number>(0);
  const [liveAttendeeCount, setLiveAttendeeCount] = useState<number>(0);
  const [liveAttendeeFeed, setLiveAttendeeFeed] = useState<Array<{
    id: string;
    name: string;
    roll: string;
    markedAt: number;
    verificationMethod?: string;
  }>>([]);

  // ENTERPRISE FILTERS
  const [filterBranch, setFilterBranch] = useState<string>('');
  const [filterSubject, setFilterSubject] = useState<string>('');
  const [filterYear, setFilterYear] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [showFilters, setShowFilters] = useState(false);

  const [newSession, setNewSession] = useState({
    subject: '',
    branch: '',
    year: '',
    duration: 60
  });

  // Dynamic subjects from database (grows based on session creation)
  const [dynamicSubjects, setDynamicSubjects] = useState<string[]>([]);

  // Listen for dynamic subjects from existing sessions
  useEffect(() => {
    const unsubSubjects = dbListen('attendance_sessions', (data) => {
      if (data) {
        const subjects = new Set<string>();
        Object.values(data).forEach((session: any) => {
          if (session.subject) {
            subjects.add(session.subject.toUpperCase());
          }
        });
        setDynamicSubjects(Array.from(subjects).sort());
      }
    });
    return () => unsubSubjects();
  }, []);

  // Filter subjects for dropdown - combine dynamic with branch-specific
  const filterSubjects = useMemo(() => {
    // Return dynamic subjects for filter (from all sessions)
    return dynamicSubjects;
  }, [dynamicSubjects]);

  // Filter sessions based on selected filters
  const filteredSessions = useMemo(() => {
    return sessions.filter(session => {
      if (filterBranch && session.branch !== filterBranch) return false;
      if (filterSubject && session.subject !== filterSubject) return false;
      if (filterYear && session.year !== filterYear) return false;
      if (filterStatus && session.status !== filterStatus) return false;
      if (filterDate && session.date !== filterDate) return false;
      return true;
    });
  }, [sessions, filterBranch, filterSubject, filterYear, filterStatus, filterDate]);

  // Clear all filters
  const clearFilters = () => {
    setFilterBranch('');
    setFilterSubject('');
    setFilterYear('');
    setFilterStatus('');
    setFilterDate('');
  };

  // Generate unique session ID
  const generateUniqueSessionId = () => {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  };

  // Load eligible students for a session
  const loadEligibleStudents = useCallback(async (session: Session) => {
    try {
      const studentsData = await dbGet('students');
      if (!studentsData) {
        setEligibleStudents([]);
        return;
      }

      const students: EligibleStudent[] = [];
      Object.entries(studentsData).forEach(([id, student]: [string, any]) => {
        const matchesAdmin = student.adminId === user?.uid || 
                           student.adminEmail?.toLowerCase() === userData?.email?.toLowerCase();
        
        // Check status === 'approved' (not boolean approved)
        const isApproved = student.status === 'approved' || student.approved === true;
        if (matchesAdmin && 
            student.branch === session.branch && 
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
  }, [user?.uid, userData?.email]);

  // Auto-end session function
  const autoEndSession = useCallback(async (sessionId: string) => {
    try {
      console.log(`⏰ Auto-ending session: ${sessionId}`);
      
      const sessionSnapshot = await dbGet(`attendance_sessions/${sessionId}`);
      if (!sessionSnapshot || sessionSnapshot.status !== 'active') {
        console.log('Session already ended or not found');
        return;
      }

      const sessionData = sessionSnapshot as Session;
      
      // Get all eligible students
      const studentsData = await dbGet('students');
      const eligibleStudents: EligibleStudent[] = [];
      const presentStudents: StudentData[] = [];
      const absentStudents: StudentData[] = [];

      if (studentsData) {
        Object.entries(studentsData).forEach(([id, student]: [string, any]) => {
          const matchesAdmin = student.adminId === sessionData.adminId || 
                             student.adminEmail?.toLowerCase() === sessionData.adminEmail?.toLowerCase();
          
          // Check status === 'approved' (not boolean approved)
          const isApproved = student.status === 'approved' || student.approved === true;
          if (matchesAdmin && 
              student.branch === sessionData.branch && 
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
              
              // Update student stats for absent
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
              if (newPercentage < 75) {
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
                    adminEmail: sessionData.adminEmail || '',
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

      // Update session status
      await dbUpdate(`attendance_sessions/${sessionId}`, {
        status: 'ended',
        endedAt: Date.now(),
        autoEnded: true,
        presentCount: presentStudents.length,
        totalStudents: presentStudents.length + absentStudents.length
      });

      // Send summary email to admin
      if (sessionData.adminEmail) {
        sendSessionEndedSummaryEmail(
          {
            id: sessionId,
            subject: sessionData.subject,
            branch: sessionData.branch,
            year: sessionData.year,
            duration: sessionData.duration,
            presentCount: presentStudents.length,
            totalStudents: presentStudents.length + absentStudents.length,
            adminEmail: sessionData.adminEmail,
            createdAt: sessionData.createdAt,
            endedAt: Date.now()
          },
          presentStudents,
          absentStudents
        );
      }

      // Clear timer
      sessionEndTimers.delete(sessionId);
      
      toast.success(`Session auto-ended. ${presentStudents.length}/${presentStudents.length + absentStudents.length} attended.`);
      console.log(`✅ Session ${sessionId} auto-ended`);
    } catch (error) {
      console.error('Auto-end session error:', error);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = dbListen(`attendance_sessions`, (data) => {
      if (data) {
        const sessionsList = Object.entries(data)
          .map(([id, session]: [string, any]) => ({ id, ...session }))
          .filter((s) => s.adminId === user?.uid)
          .sort((a, b) => b.createdAt - a.createdAt);
        setSessions(sessionsList);
        
        // Check for active session and set up auto-end timers
        const active = sessionsList.find(s => s.status === 'active');
        if (active) {
          setActiveSession(active);
          
          // Set up auto-end timer if not already set
          if (!sessionEndTimers.has(active.id) && active.expiresAt) {
            const timeUntilEnd = active.expiresAt - Date.now();
            if (timeUntilEnd > 0) {
              const timer = setTimeout(() => autoEndSession(active.id), timeUntilEnd);
              sessionEndTimers.set(active.id, timer);
              console.log(`⏱️ Auto-end timer set for ${timeUntilEnd / 60000} minutes`);
            } else if (active.status === 'active') {
              // Session should have ended, end it now
              autoEndSession(active.id);
            }
          }
          
          // Start QR refresh
          if (!qrIntervalRef.current) {
            startQRRefresh(active.id);
          }
        } else {
          setActiveSession(null);
          setActiveSessionStudentCount(0);
          stopQRRefresh();
        }
      } else {
        setSessions([]);
        setActiveSession(null);
        setActiveSessionStudentCount(0);
      }
      setLoading(false);
    });

    return () => {
      unsubscribe();
      stopQRRefresh();
      // Clear all timers on unmount
      sessionEndTimers.forEach(timer => clearTimeout(timer));
      sessionEndTimers.clear();
    };
  }, [user, autoEndSession]);

  // FAST: Load student count when active session changes
  useEffect(() => {
    if (!activeSession) {
      setActiveSessionStudentCount(0);
      return;
    }
    
    // If totalStudents is already set, use it
    if (activeSession.totalStudents && activeSession.totalStudents > 0) {
      setActiveSessionStudentCount(activeSession.totalStudents);
      return;
    }
    
    // Otherwise, fetch eligible students count dynamically
    const loadCount = async () => {
      try {
        const studentsData = await dbGet('students');
        if (!studentsData) {
          setActiveSessionStudentCount(0);
          return;
        }
        
        let count = 0;
        Object.values(studentsData).forEach((student: any) => {
          const matchesAdmin = student.adminId === user?.uid || 
                             student.adminEmail?.toLowerCase() === userData?.email?.toLowerCase();
          
          // Check status === 'approved' (not boolean approved)
          const isApproved = student.status === 'approved' || student.approved === true;
          if (matchesAdmin && 
              student.branch === activeSession.branch && 
              student.year === activeSession.year && 
              isApproved) {
            count++;
          }
        });
        
        setActiveSessionStudentCount(count);
        
        // Also update in database for future reference
        if (count > 0 && activeSession.id) {
          dbUpdate(`attendance_sessions/${activeSession.id}`, { totalStudents: count });
        }
      } catch (error) {
        console.error('Error loading student count:', error);
      }
    };
    
    loadCount();
  }, [activeSession?.id, activeSession?.branch, activeSession?.year, activeSession?.totalStudents, user?.uid, userData?.email]);

  // REAL-TIME: Listen for attendee updates on active session
  useEffect(() => {
    if (!activeSession?.id) {
      setLiveAttendeeCount(0);
      setLiveAttendeeFeed([]);
      return;
    }
    
    const unsubscribe = dbListen(`attendance_sessions/${activeSession.id}/attendees`, (data) => {
      if (data) {
        const attendees = Object.entries(data).map(([id, attendee]: [string, any]) => ({
          id,
          name: attendee.studentName || attendee.name || 'Student',
          roll: attendee.studentRoll || attendee.roll || '',
          markedAt: attendee.markedAt || attendee.timestamp || Date.now(),
          verificationMethod: attendee.verificationMethod || 'face'
        }));
        
        // Sort by most recent first
        const sorted = attendees.sort((a, b) => b.markedAt - a.markedAt);
        setLiveAttendeeFeed(sorted.slice(0, 10)); // Keep last 10
        setLiveAttendeeCount(attendees.length);
      } else {
        setLiveAttendeeFeed([]);
        setLiveAttendeeCount(0);
      }
    });
    
    return () => unsubscribe();
  }, [activeSession?.id]);

  const generateQRCode = async (number: string) => {
    if (qrCanvasRef.current) {
      try {
        await QRCode.toCanvas(qrCanvasRef.current, number, {
          width: 250,
          margin: 2,
          color: { dark: '#1d4ed8', light: '#ffffff' }
        });
      } catch (error) {
        console.error('QR generation error:', error);
      }
    }
  };

  const startQRRefresh = (sessionId: string) => {
    if (qrIntervalRef.current) {
      clearInterval(qrIntervalRef.current);
    }

    let count = 5;
    const generateNew = async () => {
      // Generate 6-digit code
      const newNumber = String(Math.floor(Math.random() * 900000) + 100000);
      setQrNumber(newNumber);
      await generateQRCode(newNumber);
      
      // Update in database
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

  const handleCreateSession = async () => {
    if (!newSession.subject || !newSession.branch || !newSession.year) {
      toast.error('Please fill all fields');
      return;
    }

    try {
      const now = new Date();
      const endTime = new Date(now.getTime() + newSession.duration * 60000);
      const expiresAt = now.getTime() + newSession.duration * 60000;
      
      // Generate unique session data
      const sessionData = {
        subject: newSession.subject,
        branch: newSession.branch,
        year: newSession.year,
        date: now.toISOString().split('T')[0],
        startTime: now.toTimeString().slice(0, 5),
        endTime: endTime.toTimeString().slice(0, 5),
        duration: newSession.duration,
        status: 'active',
        adminId: user?.uid,
        adminEmail: userData?.email || user?.email,
        createdAt: Date.now(),
        expiresAt: expiresAt,
        attendees: {},
        currentQRNumber: String(Math.floor(Math.random() * 900000) + 100000),
        // Unique session identifier
        sessionKey: generateUniqueSessionId()
      };

      // Get eligible students
      const studentsData = await dbGet('students');
      const eligibleStudentIds: string[] = [];
      
      if (studentsData) {
        Object.entries(studentsData).forEach(([id, student]: [string, any]) => {
          const matchesAdmin = student.adminId === user?.uid || 
                             student.adminEmail?.toLowerCase() === userData?.email?.toLowerCase();
          
          // Check status === 'approved' (not boolean approved)
          const isApproved = student.status === 'approved' || student.approved === true;
          if (matchesAdmin && 
              student.branch === newSession.branch && 
              student.year === newSession.year && 
              isApproved) {
            eligibleStudentIds.push(id);
          }
        });
      }

      const fullSessionData = {
        ...sessionData,
        eligibleStudentIds,
        totalStudents: eligibleStudentIds.length,
        presentCount: 0
      };

      const sessionId = await dbPush('attendance_sessions', fullSessionData);
      
      // Set up auto-end timer
      const timer = setTimeout(() => autoEndSession(sessionId!), newSession.duration * 60000);
      sessionEndTimers.set(sessionId!, timer);
      
      setActiveSession({ id: sessionId!, ...fullSessionData } as Session);
      startQRRefresh(sessionId!);
      
      setShowCreateModal(false);
      setNewSession({ subject: '', branch: '', year: '', duration: 60 });
      toast.success(`Session created! ${eligibleStudentIds.length} students eligible. Auto-ends in ${newSession.duration} minutes.`);
    } catch (error) {
      console.error('Create session error:', error);
      toast.error('Failed to create session');
    }
  };

  const handleEndSession = async () => {
    if (!activeSession) return;

    try {
      stopQRRefresh();
      
      // Clear auto-end timer
      if (sessionEndTimers.has(activeSession.id)) {
        clearTimeout(sessionEndTimers.get(activeSession.id));
        sessionEndTimers.delete(activeSession.id);
      }
      
      // Call auto-end to process absent students and send emails
      await autoEndSession(activeSession.id);
      
      setActiveSession(null);
    } catch (error) {
      console.error('End session error:', error);
      toast.error('Failed to end session');
    }
  };

  // Manual attendance marking
  const handleManualMark = async (studentId: string, student: EligibleStudent) => {
    if (!selectedSession) return;
    
    setManualMarkingStudent(studentId);
    try {
      const attendanceRecord = {
        studentId,
        studentName: student.name,
        rollNumber: student.roll,
        markedAt: Date.now(),
        verificationMethod: 'manual_admin',
        manuallyMarked: true,
        markedBy: user?.uid,
        markedByEmail: userData?.email
      };

      await dbSet(
        `attendance_sessions/${selectedSession.id}/attendees/${studentId}`,
        attendanceRecord
      );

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

      // Log audit
      await dbPush('attendance_audit_log', {
        type: 'manual_attendance',
        sessionId: selectedSession.id,
        studentId,
        studentName: student.name,
        markedBy: user?.uid,
        markedByEmail: userData?.email,
        timestamp: Date.now(),
        reason: 'Manual marking by admin'
      });

      // Reload students
      await loadEligibleStudents(selectedSession);
      
      toast.success(`Attendance marked for ${student.name}`);
    } catch (error) {
      console.error('Manual mark error:', error);
      toast.error('Failed to mark attendance');
    } finally {
      setManualMarkingStudent(null);
    }
  };

  const viewSessionStudents = async (session: Session) => {
    setSelectedSession(session);
    await loadEligibleStudents(session);
    setShowStudentsModal(true);
  };

  const getAttendeeCount = (session: Session) => {
    return session.attendees ? Object.keys(session.attendees).length : 0;
  };

  const getTimeRemaining = (session: Session) => {
    if (!session.expiresAt || session.status === 'ended') return null;
    const remaining = Math.max(0, Math.floor((session.expiresAt - Date.now()) / 60000));
    return remaining;
  };

  return (
    <div className="space-y-6">
      {/* Active Session */}
      {activeSession && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-2xl p-6 border-2 border-success/50"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-3 h-3 bg-success rounded-full animate-pulse" />
              <h3 className="text-lg font-bold text-foreground">Active Session</h3>
              {activeSession.expiresAt && (
                <span className="text-sm text-muted-foreground">
                  (Auto-ends in {getTimeRemaining(activeSession)} min)
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => viewSessionStudents(activeSession)}
              >
                <Users className="w-4 h-4 mr-2" />
                View Students
              </Button>
              <Button variant="destructive" size="sm" onClick={handleEndSession}>
                <Square className="w-4 h-4 mr-2" />
                End Session
              </Button>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Session Info */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-muted/50 rounded-xl p-4">
                  <p className="text-muted-foreground text-sm">Subject</p>
                  <p className="text-foreground font-bold">{activeSession.subject}</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-4">
                  <p className="text-muted-foreground text-sm">Branch & Year</p>
                  <p className="text-foreground font-bold">{activeSession.branch} - {activeSession.year}</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-4">
                  <p className="text-muted-foreground text-sm">Duration</p>
                  <p className="text-foreground font-bold">{activeSession.duration} mins</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-4">
                  <p className="text-muted-foreground text-sm">Attendees</p>
                  <p className="text-foreground font-bold flex items-center gap-2">
                    <span className="text-success">{liveAttendeeCount}</span>
                    <span className="text-muted-foreground">/</span>
                    <span>{activeSessionStudentCount || activeSession.totalStudents || 0}</span>
                    {liveAttendeeCount > 0 && <span className="w-2 h-2 bg-success rounded-full animate-pulse" />}
                  </p>
                </div>
              </div>

              {/* LIVE ATTENDANCE FEED */}
              <div className="bg-muted/30 rounded-xl p-4 border border-border/50">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
                    <span className="text-sm font-semibold text-foreground">Live Attendance Feed</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {liveAttendeeFeed.length > 0 ? 'Real-time updates' : 'Waiting for check-ins...'}
                  </span>
                </div>
                
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {liveAttendeeFeed.length > 0 ? (
                    liveAttendeeFeed.map((student, index) => (
                      <motion.div
                        key={student.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.05 }}
                        className="flex items-center gap-3 p-2 bg-success/10 rounded-lg border border-success/20"
                      >
                        <div className="w-8 h-8 bg-success/20 rounded-full flex items-center justify-center">
                          <UserCheck className="w-4 h-4 text-success" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{student.name}</p>
                          <p className="text-xs text-muted-foreground">
                            Roll: {student.roll} • {student.verificationMethod === 'face' ? '🔐 Face Verified' : '📝 Manual'}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-success font-medium">Present</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(student.markedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </motion.div>
                    ))
                  ) : (
                    <div className="text-center py-6 text-muted-foreground">
                      <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">No students have marked attendance yet</p>
                      <p className="text-xs">They'll appear here in real-time</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* QR Code */}
            <div className="bg-white rounded-2xl p-6 flex flex-col items-center">
              <div className="flex items-center gap-2 mb-4">
                <QrCode className="w-5 h-5 text-primary" />
                <span className="font-bold text-gray-800">Scan to Mark Attendance</span>
              </div>
              <canvas ref={qrCanvasRef} className="mb-4" />
              <div className="flex items-center gap-4">
                <div className="text-center">
                  <p className="text-gray-500 text-sm">Session Code</p>
                  <p className="text-3xl font-black text-primary tracking-wider">{qrNumber}</p>
                </div>
                <div className="w-px h-12 bg-gray-200" />
                <div className="text-center">
                  <p className="text-gray-500 text-sm">Refresh in</p>
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold text-white ${
                    countdown <= 1 ? 'bg-red-500' : countdown <= 2 ? 'bg-orange-500' : 'bg-green-500'
                  }`}>
                    {countdown}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* Sessions Management */}
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
              <CalendarCheck className="w-6 h-6 text-primary" />
              Session Management
            </h2>
            <p className="text-muted-foreground text-sm mt-1">
              Create and manage attendance sessions with auto-end functionality
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
              className={showFilters ? 'bg-primary/10 border-primary' : ''}
            >
              <Filter className="w-4 h-4 mr-2" />
              Filters
              {(filterBranch || filterSubject || filterYear || filterStatus || filterDate) && (
                <span className="ml-2 w-5 h-5 bg-primary text-white rounded-full text-xs flex items-center justify-center">
                  {[filterBranch, filterSubject, filterYear, filterStatus, filterDate].filter(Boolean).length}
                </span>
              )}
            </Button>
            <Button
              onClick={() => setShowCreateModal(true)}
              disabled={!!activeSession}
              className="bg-gradient-primary hover:opacity-90"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Session
            </Button>
          </div>
        </div>

        {/* ENTERPRISE FILTERS */}
        <AnimatePresence>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6 p-4 bg-muted/30 rounded-xl border border-border/50">
                {/* Branch Filter */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Branch</label>
                  <select
                    value={filterBranch}
                    onChange={(e) => {
                      setFilterBranch(e.target.value);
                      setFilterSubject(''); // Reset subject when branch changes
                    }}
                    className="w-full h-9 px-2 text-sm bg-background border border-border rounded-md text-foreground"
                  >
                    <option value="">All Branches</option>
                    {BRANCH_OPTIONS.map(branch => (
                      <option key={branch.id} value={branch.id}>
                        {branch.shortName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Subject Filter (Dynamic from sessions) */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Subject</label>
                  <select
                    value={filterSubject}
                    onChange={(e) => setFilterSubject(e.target.value)}
                    className="w-full h-9 px-2 text-sm bg-background border border-border rounded-md text-foreground"
                  >
                    <option value="">All Subjects</option>
                    {filterSubjects.map(subject => (
                      <option key={subject} value={subject}>
                        {subject}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Year Filter */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Year</label>
                  <select
                    value={filterYear}
                    onChange={(e) => setFilterYear(e.target.value)}
                    className="w-full h-9 px-2 text-sm bg-background border border-border rounded-md text-foreground"
                  >
                    <option value="">All Years</option>
                    {YEAR_OPTIONS.map(year => (
                      <option key={year.id} value={year.id}>{year.name}</option>
                    ))}
                  </select>
                </div>

                {/* Status Filter */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Status</label>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="w-full h-9 px-2 text-sm bg-background border border-border rounded-md text-foreground"
                  >
                    <option value="">All Status</option>
                    <option value="active">Active</option>
                    <option value="ended">Ended</option>
                  </select>
                </div>

                {/* Date Filter */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Date</label>
                  <Input
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="h-9 text-sm bg-background"
                  />
                </div>

                {/* Clear Filters */}
                <div className="flex items-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    className="w-full h-9 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4 mr-1" />
                    Clear
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* View Controls */}
        <div className="flex items-center gap-2 mb-6">
          {['day', 'week', 'month'].map((mode) => (
            <Button
              key={mode}
              variant={viewMode === mode ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode(mode as any)}
              className="capitalize"
            >
              {mode}
            </Button>
          ))}
          {filteredSessions.length !== sessions.length && (
            <span className="text-sm text-muted-foreground ml-4">
              Showing {filteredSessions.length} of {sessions.length} sessions
            </span>
          )}
        </div>

        {/* Sessions List */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <CalendarCheck className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">No sessions yet</p>
            <p className="text-sm">Create your first session to get started</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSessions.slice(0, 20).map((session) => (
              <div
                key={session.id}
                className={`flex items-center justify-between p-4 rounded-xl transition-all ${
                  session.status === 'active' 
                    ? 'bg-success/10 border border-success/30' 
                    : 'bg-muted/30 hover:bg-muted/50'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                    session.status === 'active' ? 'bg-success' : 'bg-muted'
                  }`}>
                    <CalendarCheck className={`w-5 h-5 ${
                      session.status === 'active' ? 'text-white' : 'text-muted-foreground'
                    }`} />
                  </div>
                  <div>
                    <p className="font-semibold text-foreground">{session.subject}</p>
                    <p className="text-sm text-muted-foreground">
                      {session.branch} • {session.year} • {session.date}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-sm font-medium text-foreground">
                      {getAttendeeCount(session)}/{session.totalStudents || 0} attendees
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {session.startTime} - {session.endTime}
                      {session.autoEnded && ' (Auto-ended)'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => viewSessionStudents(session)}
                  >
                    <Users className="w-4 h-4" />
                  </Button>
                  <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                    session.status === 'active' 
                      ? 'bg-success text-white' 
                      : 'bg-muted text-muted-foreground'
                  }`}>
                    {session.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Session Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setShowCreateModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-card rounded-2xl p-6 max-w-md w-full"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-foreground">Create New Session</h3>
                <button onClick={() => setShowCreateModal(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Branch Selection */}
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Branch</label>
                  <select
                    value={newSession.branch}
                    onChange={(e) => setNewSession({ ...newSession, branch: e.target.value, subject: '' })}
                    className="w-full h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
                  >
                    <option value="">Select Branch</option>
                    {BRANCH_OPTIONS.map(branch => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Subject Input (Manual Entry with Auto-CAPS) */}
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block flex items-center gap-2">
                    <BookOpen className="w-4 h-4" />
                    Subject (Enter Manually)
                  </label>
                  <Input
                    type="text"
                    placeholder="Enter subject name (e.g., MATHEMATICS)"
                    value={newSession.subject}
                    onChange={(e) => setNewSession({ ...newSession, subject: e.target.value.toUpperCase() })}
                    className="bg-muted/50 border-border/50 uppercase"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Subject will be auto-converted to UPPERCASE and saved for future filters
                  </p>
                  {/* Show recent subjects as suggestions */}
                  {dynamicSubjects.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs text-muted-foreground mb-1">Recent subjects:</p>
                      <div className="flex flex-wrap gap-1">
                        {dynamicSubjects.slice(0, 5).map(subject => (
                          <button
                            key={subject}
                            type="button"
                            onClick={() => setNewSession({ ...newSession, subject })}
                            className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full hover:bg-primary/20 transition-colors"
                          >
                            {subject}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Year Selection */}
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Year</label>
                  <select
                    value={newSession.year}
                    onChange={(e) => setNewSession({ ...newSession, year: e.target.value })}
                    className="w-full h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
                  >
                    <option value="">Select Year</option>
                    {YEAR_OPTIONS.map(year => (
                      <option key={year.id} value={year.id}>{year.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Duration (minutes)</label>
                  <Input
                    type="number"
                    value={newSession.duration}
                    onChange={(e) => setNewSession({ ...newSession, duration: parseInt(e.target.value) || 60 })}
                    className="bg-muted/50 border-border/50"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Session will auto-end after this duration
                  </p>
                </div>

                <Button onClick={handleCreateSession} className="w-full bg-gradient-primary">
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
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setShowStudentsModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-card rounded-2xl p-6 max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-xl font-bold text-foreground">Session Students</h3>
                  <p className="text-sm text-muted-foreground">
                    {selectedSession.subject} - {selectedSession.branch} {selectedSession.year}
                  </p>
                </div>
                <button onClick={() => setShowStudentsModal(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex items-center gap-4 mb-4 p-3 bg-muted/30 rounded-xl">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-success" />
                  <span className="font-medium text-foreground">
                    {eligibleStudents.filter(s => s.attended).length} Present
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <UserX className="w-5 h-5 text-destructive" />
                  <span className="font-medium text-foreground">
                    {eligibleStudents.filter(s => !s.attended).length} Absent
                  </span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2">
                {eligibleStudents.map((student) => (
                  <div
                    key={student.id}
                    className={`flex items-center justify-between p-3 rounded-xl ${
                      student.attended ? 'bg-success/10 border border-success/30' : 'bg-muted/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                        student.attended ? 'bg-success' : 'bg-muted'
                      }`}>
                        {student.attended ? (
                          <CheckCircle className="w-5 h-5 text-white" />
                        ) : (
                          <UserX className="w-5 h-5 text-muted-foreground" />
                        )}
                      </div>
                      <div>
                        <p className="font-medium text-foreground">{student.name}</p>
                        <p className="text-xs text-muted-foreground">{student.roll}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {student.attended ? (
                        <div className="text-right">
                          <span className="text-sm text-success font-medium">Present</span>
                          <p className="text-xs text-muted-foreground">
                            {student.verificationMethod === 'manual_admin' ? 'Manual' : student.verificationMethod}
                          </p>
                        </div>
                      ) : (
                        selectedSession.status === 'active' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleManualMark(student.id, student)}
                            disabled={manualMarkingStudent === student.id}
                          >
                            {manualMarkingStudent === student.id ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <UserCheck className="w-4 h-4 mr-1" />
                                Mark Present
                              </>
                            )}
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SessionsTab;
