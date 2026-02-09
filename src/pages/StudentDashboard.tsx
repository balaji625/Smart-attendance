import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  GraduationCap, LogOut, User, Percent, Calendar, TrendingUp, 
  CheckCircle, XCircle, Clock, Hash, Send, Camera, Scan,
  BarChart3, History, Award, AlertTriangle, Menu, X, Bell, Shield,
  Mail, FileText, Download, RefreshCw, Lock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { auth, dbGet, dbSet, dbListen, dbUpdate, getAllFaceEmbeddings } from '@/lib/firebase';
import { toast } from 'sonner';
import FaceRecognitionScanner from '@/components/FaceRecognitionScanner';
import { MatchResult } from '@/hooks/useFaceRecognition';
import { checkLowAttendanceAlert, sendAttendanceConfirmation, calculateSessionsNeeded } from '@/lib/parentNotifications';

interface AttendanceRecord {
  sessionId: string;
  subject: string;
  date: string;
  markedAt: number;
  verificationMethod: string;
}

interface Session {
  id: string;
  subject: string;
  branch: string;
  year: string;
  date: string;
  status: string;
  currentQRNumber: string;
  attendees?: Record<string, any>;
  expiresAt?: number;
}

// ENTERPRISE VERIFICATION STATES
type VerificationStep = 'idle' | 'face_required' | 'face_scanning' | 'face_verified' | 'code_entry' | 'submitting' | 'complete' | 'failed';

const StudentDashboard = () => {
  const navigate = useNavigate();
  const { user, userData, userType } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sessionCode, setSessionCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeSessions, setActiveSessions] = useState<Session[]>([]);
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [stats, setStats] = useState({
    totalSessions: 0,
    attendedSessions: 0,
    percentage: 0,
    streak: 0,
    rank: 0
  });

  // ENTERPRISE FACE → CODE VERIFICATION STATE
  const [verificationStep, setVerificationStep] = useState<VerificationStep>('idle');
  const [showFaceScanner, setShowFaceScanner] = useState(false);
  const [faceVerified, setFaceVerified] = useState(false);
  const [faceConfidence, setFaceConfidence] = useState<number>(0);
  const [faceFailCount, setFaceFailCount] = useState(0);
  const MAX_FACE_FAIL_ATTEMPTS = 3;
  
  // Parent notification state
  const [lowAttendanceAlertSent, setLowAttendanceAlertSent] = useState(false);
  const [notificationPreferences, setNotificationPreferences] = useState({
    sendParentAlerts: true,
    sendConfirmations: false
  });

  useEffect(() => {
    if (!user || userType !== 'student') {
      navigate('/student-auth');
      return;
    }

    fetchData();
    
    // Set up real-time session listener
    const unsubscribe = dbListen('attendance_sessions', (data) => {
      if (data) {
        const sessions = Object.entries(data)
          .map(([id, s]: [string, any]) => ({ id, ...s }))
          .filter((s: Session) => 
            s.status === 'active' && 
            s.branch === userData?.branch && 
            s.year === userData?.year
          );
        setActiveSessions(sessions);
      }
    });

    return () => unsubscribe();
  }, [user, userData, userType, navigate]);

  const fetchData = async () => {
    try {
      // Fetch active sessions for student's branch/year
      const sessionsData = await dbGet('attendance_sessions');
      if (sessionsData) {
        const sessions = Object.entries(sessionsData)
          .map(([id, s]: [string, any]) => ({ id, ...s }))
          .filter((s: Session) => 
            s.status === 'active' && 
            s.branch === userData?.branch && 
            s.year === userData?.year
          );
        setActiveSessions(sessions);
      }

      // Fetch attendance history
      const allSessions = sessionsData ? Object.entries(sessionsData) : [];
      const history: AttendanceRecord[] = [];
      let attended = 0;
      let total = 0;

      allSessions.forEach(([id, session]: [string, any]) => {
        if (session.branch === userData?.branch && session.year === userData?.year) {
          total++;
          if (session.attendees && session.attendees[user?.uid]) {
            attended++;
            history.push({
              sessionId: id,
              subject: session.subject,
              date: session.date,
              markedAt: session.attendees[user?.uid].markedAt,
              verificationMethod: session.attendees[user?.uid].verificationMethod || 'code'
            });
          }
        }
      });

      setAttendanceHistory(history.sort((a, b) => b.markedAt - a.markedAt));
      
      // Calculate stats
      const percentage = total > 0 ? Math.round((attended / total) * 100) : 0;
      
      // Calculate streak
      let streak = 0;
      const sortedHistory = [...history].sort((a, b) => b.markedAt - a.markedAt);
      for (const record of sortedHistory) {
        const recordDate = new Date(record.date).toDateString();
        const today = new Date().toDateString();
        const yesterday = new Date(Date.now() - 86400000).toDateString();
        
        if (recordDate === today || recordDate === yesterday) {
          streak++;
        } else {
          break;
        }
      }

      setStats({
        totalSessions: total,
        attendedSessions: attended,
        percentage,
        streak,
        rank: 1
      });

      // Check for low attendance and send alert if needed
      if (percentage < 75 && userData && !lowAttendanceAlertSent && notificationPreferences.sendParentAlerts) {
        const alertSent = await checkLowAttendanceAlert(
          user?.uid || '',
          {
            name: userData.name,
            rollNumber: userData.rollNumber,
            branch: userData.branch,
            year: userData.year,
            parentEmail: userData.parentEmail,
            email: userData.email
          },
          { percentage, attended, total }
        );
        if (alertSent) {
          setLowAttendanceAlertSent(true);
          toast.info('Low attendance alert sent to parent/guardian');
        }
      }

      setLoading(false);
    } catch (error) {
      console.error('Fetch data error:', error);
      setLoading(false);
    }
  };

  // ENTERPRISE: Start Face Verification (MANDATORY FIRST STEP)
  const startAttendanceProcess = () => {
    if (activeSessions.length === 0) {
      toast.error('No active sessions available');
      return;
    }
    
    // Reset state
    setFaceVerified(false);
    setFaceConfidence(0);
    setSessionCode('');
    setVerificationStep('face_required');
    
    // Open face scanner
    setShowFaceScanner(true);
  };

  // ENTERPRISE: Handle Face Match Result
  const handleFaceMatch = async (result: MatchResult) => {
    setShowFaceScanner(false);
    
    if (!result.matched) {
      // Face verification failed
      const newFailCount = faceFailCount + 1;
      setFaceFailCount(newFailCount);
      
      if (newFailCount >= MAX_FACE_FAIL_ATTEMPTS) {
        // Force logout after max failures
        toast.error('Face verification failed 3 times. Please login again.');
        setVerificationStep('failed');
        
        // Delay logout to show message
        setTimeout(async () => {
          await auth.signOut();
          navigate('/student-auth');
        }, 2000);
        return;
      }
      
      toast.error(`Face verification failed. ${MAX_FACE_FAIL_ATTEMPTS - newFailCount} attempts remaining.`);
      setVerificationStep('face_required');
      return;
    }

    // Check if face matches current user
    if (result.userId !== user?.uid) {
      const newFailCount = faceFailCount + 1;
      setFaceFailCount(newFailCount);
      
      toast.error('Face does not match your registered profile.');
      
      if (newFailCount >= MAX_FACE_FAIL_ATTEMPTS) {
        toast.error('Too many failed attempts. Please login again.');
        setTimeout(async () => {
          await auth.signOut();
          navigate('/student-auth');
        }, 2000);
        return;
      }
      
      setVerificationStep('face_required');
      return;
    }

    // Face verified successfully!
    setFaceVerified(true);
    setFaceConfidence(result.confidence);
    setFaceFailCount(0);
    setVerificationStep('code_entry');
    
    toast.success(`Identity verified! (${result.confidence}% confidence). Now enter the session code.`);
  };

  // ENTERPRISE: Handle Code Submit (ONLY after face verification)
  const handleCodeSubmit = async () => {
    // CRITICAL: Code entry is ONLY allowed after face verification
    if (!faceVerified) {
      toast.error('Face verification required before entering code');
      setVerificationStep('face_required');
      setShowFaceScanner(true);
      return;
    }

    if (!sessionCode.trim()) {
      toast.error('Please enter a session code');
      return;
    }

    if (sessionCode.length !== 6) {
      toast.error('Session code must be 6 digits');
      return;
    }

    setVerificationStep('submitting');
    setSubmitting(true);
    
    try {
      // Find matching session
      const matchingSession = activeSessions.find(
        s => s.currentQRNumber === sessionCode
      );

      if (!matchingSession) {
        throw new Error('Invalid session code. Please check and try again.');
      }

      // Check if session has expired
      if (matchingSession.expiresAt && matchingSession.expiresAt < Date.now()) {
        throw new Error('This session has expired.');
      }

      // Check if already marked
      if (matchingSession.attendees && matchingSession.attendees[user?.uid]) {
        throw new Error('You have already marked attendance for this session.');
      }

      // Mark attendance with FACE + CODE verification
      const attendanceRecord = {
        studentId: user?.uid,
        studentName: userData?.name,
        rollNumber: userData?.rollNumber,
        markedAt: Date.now(),
        verificationMethod: 'face+code',
        faceVerified: true,
        faceConfidence: faceConfidence,
        codeVerified: true,
        enterpriseGrade: true
      };

      await dbSet(
        `attendance_sessions/${matchingSession.id}/attendees/${user?.uid}`,
        attendanceRecord
      );

      // Update student stats
      const studentData = await dbGet(`students/${user?.uid}`);
      if (studentData) {
        const newTotal = (studentData.totalSessions || 0) + 1;
        const newAttended = (studentData.attendedSessions || 0) + 1;
        const newPercentage = Math.round((newAttended / newTotal) * 100);
        
        await dbUpdate(`students/${user?.uid}`, {
          totalSessions: newTotal,
          attendedSessions: newAttended,
          attendancePercentage: newPercentage,
          lastSessionAttendance: 'present',
          lastSessionDate: Date.now(),
          lastSessionSubject: matchingSession.subject
        });
      }

      // Send confirmation to parent if enabled
      if (notificationPreferences.sendConfirmations && userData) {
        sendAttendanceConfirmation(
          {
            name: userData.name,
            rollNumber: userData.rollNumber,
            branch: userData.branch,
            year: userData.year,
            parentEmail: userData.parentEmail,
            email: userData.email
          },
          {
            subject: matchingSession.subject,
            date: matchingSession.date,
            verificationMethod: 'Face + Code (Enterprise)'
          }
        );
      }

      setVerificationStep('complete');
      toast.success('🎉 Attendance marked successfully with enterprise-grade verification!');
      
      // Reset state after success
      setTimeout(() => {
        setSessionCode('');
        setFaceVerified(false);
        setFaceConfidence(0);
        setVerificationStep('idle');
        fetchData();
      }, 2000);
      
    } catch (error: any) {
      console.error('Submit error:', error);
      toast.error(error.message || 'Failed to mark attendance');
      setVerificationStep('code_entry');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await auth.signOut();
      toast.success('Logged out successfully');
      navigate('/');
    } catch (error) {
      toast.error('Failed to logout');
    }
  };

  const getAttendanceColor = (percentage: number) => {
    if (percentage >= 90) return 'text-success';
    if (percentage >= 75) return 'text-warning';
    return 'text-destructive';
  };

  const getAttendanceBg = (percentage: number) => {
    if (percentage >= 90) return 'bg-success/10';
    if (percentage >= 75) return 'bg-warning/10';
    return 'bg-destructive/10';
  };

  const getVerificationStepInfo = () => {
    switch (verificationStep) {
      case 'face_required':
        return { step: 1, label: 'Face Verification Required', color: 'text-warning' };
      case 'face_scanning':
        return { step: 1, label: 'Scanning Face...', color: 'text-primary' };
      case 'face_verified':
        return { step: 2, label: 'Face Verified ✓', color: 'text-success' };
      case 'code_entry':
        return { step: 2, label: 'Enter Session Code', color: 'text-primary' };
      case 'submitting':
        return { step: 3, label: 'Submitting...', color: 'text-primary' };
      case 'complete':
        return { step: 3, label: 'Complete ✓', color: 'text-success' };
      case 'failed':
        return { step: 0, label: 'Verification Failed', color: 'text-destructive' };
      default:
        return { step: 0, label: 'Start Verification', color: 'text-muted-foreground' };
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Face Recognition Scanner Modal */}
      <AnimatePresence>
        {showFaceScanner && (
          <FaceRecognitionScanner
            onMatch={handleFaceMatch}
            onClose={() => {
              setShowFaceScanner(false);
              if (!faceVerified) {
                setVerificationStep('face_required');
              }
            }}
            userId={user?.uid}
            autoStart={true}
          />
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="bg-card/95 backdrop-blur-xl border-b border-border/50 sticky top-0 z-50">
        <div className="container mx-auto px-4 lg:px-6">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-primary rounded-xl flex items-center justify-center shadow-lg">
                <GraduationCap className="w-5 h-5 text-white" />
              </div>
              <div className="hidden sm:block">
                <h1 className="text-lg font-bold text-foreground">Student Portal</h1>
                <span className="text-xs text-muted-foreground">Enterprise Attendance</span>
              </div>
            </div>

            {/* Desktop Actions */}
            <div className="hidden lg:flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/student-profile')}
                className="text-muted-foreground hover:text-foreground"
              >
                <User className="w-4 h-4 mr-2" />
                Profile
              </Button>
              
              <div className="flex items-center gap-3 px-4 py-2 bg-muted/50 rounded-xl">
                {userData?.photoURL ? (
                  <img src={userData.photoURL} alt={userData?.name} className="w-9 h-9 rounded-lg object-cover" />
                ) : (
                  <div className="w-9 h-9 bg-gradient-primary rounded-lg flex items-center justify-center">
                    <User className="w-5 h-5 text-white" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold text-foreground">{userData?.name}</p>
                  <p className="text-xs text-muted-foreground">{userData?.rollNumber} • {userData?.branch}</p>
                </div>
              </div>

              <Button
                variant="ghost"
                onClick={handleLogout}
                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              >
                <LogOut className="w-5 h-5 mr-2" />
                Logout
              </Button>
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 text-muted-foreground hover:text-foreground"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="lg:hidden bg-card border-b border-border"
          >
            <div className="p-4 space-y-2">
              <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-xl mb-4">
                {userData?.photoURL ? (
                  <img src={userData.photoURL} alt={userData?.name} className="w-12 h-12 rounded-xl object-cover" />
                ) : (
                  <div className="w-12 h-12 bg-gradient-primary rounded-xl flex items-center justify-center">
                    <User className="w-6 h-6 text-white" />
                  </div>
                )}
                <div>
                  <p className="font-semibold text-foreground">{userData?.name}</p>
                  <p className="text-sm text-muted-foreground">{userData?.rollNumber}</p>
                </div>
              </div>

              {[
                { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
                { id: 'mark', label: 'Mark Attendance', icon: CheckCircle },
                { id: 'history', label: 'History', icon: History }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                    activeTab === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  <tab.icon className="w-5 h-5" />
                  <span className="font-medium">{tab.label}</span>
                </button>
              ))}

              <button
                onClick={() => {
                  navigate('/student-profile');
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-muted-foreground hover:bg-muted transition-all"
              >
                <User className="w-5 h-5" />
                <span className="font-medium">Profile</span>
              </button>

              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-destructive hover:bg-destructive/10 transition-all"
              >
                <LogOut className="w-5 h-5" />
                <span className="font-medium">Logout</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="container mx-auto px-4 lg:px-6 py-6">
        {/* Desktop Tabs */}
        <div className="hidden lg:flex items-center gap-2 mb-6 bg-card/50 p-2 rounded-2xl border border-border/50">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
            { id: 'mark', label: 'Mark Attendance', icon: CheckCircle },
            { id: 'history', label: 'Attendance History', icon: History }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-primary text-primary-foreground shadow-lg'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Stats Grid */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="glass rounded-2xl p-5 border border-border/50"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className={`p-3 rounded-xl ${getAttendanceBg(stats.percentage)}`}>
                      <Percent className={`w-6 h-6 ${getAttendanceColor(stats.percentage)}`} />
                    </div>
                    <TrendingUp className={`w-5 h-5 ${getAttendanceColor(stats.percentage)}`} />
                  </div>
                  <p className={`text-3xl font-bold ${getAttendanceColor(stats.percentage)}`}>{stats.percentage}%</p>
                  <p className="text-sm text-muted-foreground">Attendance Rate</p>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className="glass rounded-2xl p-5 border border-border/50"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="p-3 rounded-xl bg-success/10">
                      <CheckCircle className="w-6 h-6 text-success" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold text-foreground">{stats.attendedSessions}</p>
                  <p className="text-sm text-muted-foreground">Sessions Attended</p>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="glass rounded-2xl p-5 border border-border/50"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="p-3 rounded-xl bg-primary/10">
                      <Calendar className="w-6 h-6 text-primary" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold text-foreground">{stats.totalSessions}</p>
                  <p className="text-sm text-muted-foreground">Total Sessions</p>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="glass rounded-2xl p-5 border border-border/50"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="p-3 rounded-xl bg-warning/10">
                      <Award className="w-6 h-6 text-warning" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold text-foreground">{stats.streak}</p>
                  <p className="text-sm text-muted-foreground">Day Streak 🔥</p>
                </motion.div>
              </div>

              {/* Active Sessions Alert */}
              {activeSessions.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="glass rounded-2xl p-6 border-2 border-success/50 bg-success/5"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-3 h-3 bg-success rounded-full animate-pulse" />
                    <h3 className="text-lg font-bold text-success">Active Sessions Available!</h3>
                  </div>
                  <p className="text-muted-foreground mb-4">
                    There {activeSessions.length === 1 ? 'is' : 'are'} {activeSessions.length} active session{activeSessions.length > 1 ? 's' : ''} for your class.
                  </p>
                  <Button
                    onClick={() => setActiveTab('mark')}
                    className="bg-success hover:bg-success/90 text-white"
                  >
                    <CheckCircle className="w-4 h-4 mr-2" />
                    Mark Attendance Now
                  </Button>
                </motion.div>
              )}

              {/* Attendance Status */}
              <div className="glass rounded-2xl p-6 border border-border/50">
                <h3 className="text-lg font-bold text-foreground mb-4 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-primary" />
                  Attendance Status
                </h3>
                <div className="relative h-4 bg-muted rounded-full overflow-hidden mb-4">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${stats.percentage}%` }}
                    transition={{ duration: 1, ease: 'easeOut' }}
                    className={`h-full rounded-full ${
                      stats.percentage >= 90 ? 'bg-success' :
                      stats.percentage >= 75 ? 'bg-warning' : 'bg-destructive'
                    }`}
                  />
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {stats.attendedSessions} of {stats.totalSessions} sessions attended
                  </span>
                  <span className={`font-bold ${getAttendanceColor(stats.percentage)}`}>
                    {stats.percentage >= 75 ? 'Good Standing ✓' : 'Below Minimum ⚠️'}
                  </span>
                </div>

                {stats.percentage < 75 && (
                  <div className="mt-4 p-4 bg-destructive/10 rounded-xl flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-destructive">Low Attendance Warning</p>
                      <p className="text-sm text-muted-foreground">
                        Your attendance is below 75%. Please attend more sessions to maintain eligibility.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Info */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="glass rounded-2xl p-6 border border-border/50">
                  <h3 className="font-bold text-foreground mb-4">Student Information</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Name</span>
                      <span className="text-foreground font-medium">{userData?.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Roll Number</span>
                      <span className="text-foreground font-medium">{userData?.rollNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Branch</span>
                      <span className="text-foreground font-medium">{userData?.branch}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Year</span>
                      <span className="text-foreground font-medium">{userData?.year}</span>
                    </div>
                  </div>
                </div>

                <div className="glass rounded-2xl p-6 border border-border/50">
                  <h3 className="font-bold text-foreground mb-4">Recent Activity</h3>
                  {attendanceHistory.slice(0, 3).length > 0 ? (
                    <div className="space-y-3">
                      {attendanceHistory.slice(0, 3).map((record, i) => (
                        <div key={i} className="flex items-center gap-3 p-2 bg-success/5 rounded-lg">
                          <CheckCircle className="w-4 h-4 text-success" />
                          <div className="flex-1">
                            <p className="text-sm font-medium text-foreground">{record.subject}</p>
                            <p className="text-xs text-muted-foreground">{record.date}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-center text-muted-foreground py-4">No recent activity</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'mark' && (
            <div className="space-y-6">
              {/* Active Sessions */}
              <div className="glass rounded-2xl p-6 border border-border/50">
                <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                  <Clock className="w-6 h-6 text-primary" />
                  Active Sessions
                </h2>

                {activeSessions.length > 0 ? (
                  <div className="grid gap-4 mb-6">
                    {activeSessions.map((session) => (
                      <div
                        key={session.id}
                        className="p-4 bg-gradient-to-r from-primary/5 to-secondary/5 rounded-xl border border-primary/20"
                      >
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
                          <span className="text-success text-sm font-medium">Live Now</span>
                        </div>
                        <h3 className="text-lg font-bold text-foreground">{session.subject}</h3>
                        <p className="text-sm text-muted-foreground">
                          {session.branch} • {session.year} • {session.date}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <Clock className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p className="text-lg font-medium">No Active Sessions</p>
                    <p className="text-sm">Wait for your instructor to start a session</p>
                  </div>
                )}
              </div>

              {/* ENTERPRISE: FACE → CODE Verification Flow */}
              <div className="glass rounded-2xl p-6 border-2 border-primary/30">
                <div className="flex items-center gap-3 mb-6">
                  <Shield className="w-8 h-8 text-primary" />
                  <div>
                    <h2 className="text-xl font-bold text-foreground">Enterprise Verification</h2>
                    <p className="text-sm text-muted-foreground">Face Recognition → Code Entry (Mandatory Flow)</p>
                  </div>
                </div>

                {/* Verification Steps Indicator */}
                <div className="flex items-center justify-between mb-8">
                  {[
                    { step: 1, label: 'Face Scan', icon: Camera },
                    { step: 2, label: 'Code Entry', icon: Hash },
                    { step: 3, label: 'Complete', icon: CheckCircle }
                  ].map((item, index) => {
                    const stepInfo = getVerificationStepInfo();
                    const isActive = stepInfo.step === item.step;
                    const isComplete = stepInfo.step > item.step || verificationStep === 'complete';
                    
                    return (
                      <React.Fragment key={item.step}>
                        <div className="flex flex-col items-center gap-2">
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                            isComplete ? 'bg-success text-white' :
                            isActive ? 'bg-primary text-white animate-pulse' :
                            'bg-muted text-muted-foreground'
                          }`}>
                            {isComplete ? (
                              <CheckCircle className="w-6 h-6" />
                            ) : (
                              <item.icon className="w-6 h-6" />
                            )}
                          </div>
                          <span className={`text-xs font-medium ${
                            isActive ? 'text-primary' : isComplete ? 'text-success' : 'text-muted-foreground'
                          }`}>
                            {item.label}
                          </span>
                        </div>
                        {index < 2 && (
                          <div className={`flex-1 h-1 mx-2 rounded ${
                            stepInfo.step > item.step ? 'bg-success' : 'bg-muted'
                          }`} />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Current Step Content */}
                {verificationStep === 'idle' && (
                  <div className="text-center py-8">
                    <Button
                      onClick={startAttendanceProcess}
                      disabled={activeSessions.length === 0}
                      className="h-16 px-8 text-lg bg-gradient-primary hover:opacity-90"
                    >
                      <Camera className="w-6 h-6 mr-3" />
                      Start Face Verification
                    </Button>
                    <p className="text-sm text-muted-foreground mt-4">
                      Face verification is mandatory before code entry
                    </p>
                  </div>
                )}

                {verificationStep === 'face_required' && (
                  <div className="text-center py-8">
                    <div className="w-20 h-20 bg-warning/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Camera className="w-10 h-10 text-warning" />
                    </div>
                    <h3 className="text-lg font-bold text-foreground mb-2">Face Verification Required</h3>
                    <p className="text-muted-foreground mb-6">
                      You must verify your identity via face scan before entering the code
                    </p>
                    <Button
                      onClick={() => setShowFaceScanner(true)}
                      className="h-14 px-8 bg-gradient-primary"
                    >
                      <Scan className="w-5 h-5 mr-2" />
                      Scan My Face
                    </Button>
                    {faceFailCount > 0 && (
                      <p className="text-destructive text-sm mt-4">
                        ⚠️ {MAX_FACE_FAIL_ATTEMPTS - faceFailCount} attempts remaining
                      </p>
                    )}
                  </div>
                )}

                {verificationStep === 'code_entry' && (
                  <div className="space-y-6">
                    {/* Face Verified Badge */}
                    <div className="flex items-center justify-center gap-3 p-4 bg-success/10 rounded-xl border border-success/30">
                      <CheckCircle className="w-6 h-6 text-success" />
                      <div>
                        <p className="font-medium text-success">Face Verified ✓</p>
                        <p className="text-xs text-muted-foreground">Confidence: {faceConfidence}%</p>
                      </div>
                    </div>

                    {/* Code Entry */}
                    <div>
                      <h3 className="text-lg font-bold text-foreground mb-2 flex items-center gap-2">
                        <Hash className="w-5 h-5 text-primary" />
                        Enter Session Code
                      </h3>
                      <p className="text-muted-foreground text-sm mb-4">
                        Get the 6-digit code from your instructor
                      </p>

                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="flex-1 relative">
                          <Hash className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                          <Input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={6}
                            placeholder="Enter 6-digit code"
                            value={sessionCode}
                            onChange={(e) => setSessionCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            className="h-14 pl-12 text-2xl tracking-[0.5em] font-mono bg-muted/50 border-border/50 rounded-xl text-center"
                          />
                        </div>
                        <Button
                          onClick={handleCodeSubmit}
                          disabled={submitting || sessionCode.length !== 6}
                          className="h-14 px-8 bg-gradient-primary hover:opacity-90"
                        >
                          {submitting ? (
                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <Send className="w-5 h-5 mr-2" />
                              Submit
                            </>
                          )}
                        </Button>
                      </div>

                      {/* Code Preview */}
                      <div className="mt-6 flex justify-center gap-2">
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <div
                            key={i}
                            className={`w-12 h-14 rounded-xl border-2 flex items-center justify-center text-2xl font-bold transition-all ${
                              sessionCode[i]
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-border/50 bg-muted/30 text-muted-foreground'
                            }`}
                          >
                            {sessionCode[i] || '•'}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {verificationStep === 'complete' && (
                  <div className="text-center py-8">
                    <div className="w-20 h-20 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <CheckCircle className="w-10 h-10 text-success" />
                    </div>
                    <h3 className="text-xl font-bold text-success mb-2">Attendance Marked Successfully!</h3>
                    <p className="text-muted-foreground">
                      Verified with Face Recognition + Code Entry
                    </p>
                  </div>
                )}

                {verificationStep === 'failed' && (
                  <div className="text-center py-8">
                    <div className="w-20 h-20 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <XCircle className="w-10 h-10 text-destructive" />
                    </div>
                    <h3 className="text-xl font-bold text-destructive mb-2">Verification Failed</h3>
                    <p className="text-muted-foreground">
                      Redirecting to login...
                    </p>
                  </div>
                )}
              </div>

              {/* Security Features Info */}
              <div className="glass rounded-2xl p-6 border border-border/50">
                <div className="flex items-start gap-3">
                  <Shield className="w-6 h-6 text-primary flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-foreground mb-2">Enterprise Security Features</h3>
                    <ul className="text-sm text-muted-foreground space-y-2">
                      <li className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-primary" />
                        Mandatory Face → Code verification flow
                      </li>
                      <li className="flex items-center gap-2">
                        <Camera className="w-4 h-4 text-primary" />
                        3-frame anti-spoof with liveness detection
                      </li>
                      <li className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-warning" />
                        Force logout after 3 failed face attempts
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-success" />
                        0.45 threshold matching (industry-standard)
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6">
              <div className="glass rounded-2xl p-6 border border-border/50">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                      <History className="w-6 h-6 text-primary" />
                      Attendance History
                    </h2>
                    <p className="text-muted-foreground text-sm mt-1">
                      Complete record of your attendance
                    </p>
                  </div>
                  <div className={`px-4 py-2 rounded-full ${getAttendanceBg(stats.percentage)}`}>
                    <span className={`font-bold ${getAttendanceColor(stats.percentage)}`}>
                      {stats.percentage}% Overall
                    </span>
                  </div>
                </div>

                {attendanceHistory.length > 0 ? (
                  <div className="space-y-3">
                    {attendanceHistory.map((record, index) => (
                      <motion.div
                        key={index}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.05 }}
                        className="flex items-center justify-between p-4 bg-success/5 rounded-xl border border-success/20"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 bg-success/10 rounded-xl flex items-center justify-center">
                            <CheckCircle className="w-5 h-5 text-success" />
                          </div>
                          <div>
                            <p className="font-medium text-foreground">{record.subject}</p>
                            <p className="text-sm text-muted-foreground">{record.date}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-medium text-success">Present</p>
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            {record.verificationMethod.includes('face') ? (
                              <Camera className="w-3 h-3" />
                            ) : (
                              <Hash className="w-3 h-3" />
                            )}
                            {new Date(record.markedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <History className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p className="text-lg font-medium">No Attendance Records</p>
                    <p className="text-sm">Your attendance history will appear here</p>
                  </div>
                )}
              </div>

              {/* Monthly Summary */}
              <div className="glass rounded-2xl p-6 border border-border/50">
                <h3 className="font-bold text-foreground mb-4">Monthly Summary</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="text-center p-4 bg-muted/30 rounded-xl">
                    <p className="text-2xl font-bold text-primary">{stats.attendedSessions}</p>
                    <p className="text-xs text-muted-foreground">Present</p>
                  </div>
                  <div className="text-center p-4 bg-muted/30 rounded-xl">
                    <p className="text-2xl font-bold text-destructive">{stats.totalSessions - stats.attendedSessions}</p>
                    <p className="text-xs text-muted-foreground">Absent</p>
                  </div>
                  <div className="text-center p-4 bg-muted/30 rounded-xl">
                    <p className="text-2xl font-bold text-foreground">{stats.totalSessions}</p>
                    <p className="text-xs text-muted-foreground">Total</p>
                  </div>
                  <div className="text-center p-4 bg-muted/30 rounded-xl">
                    <p className={`text-2xl font-bold ${getAttendanceColor(stats.percentage)}`}>{stats.percentage}%</p>
                    <p className="text-xs text-muted-foreground">Rate</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </main>
    </div>
  );
};

export default StudentDashboard;
