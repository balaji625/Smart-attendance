import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  User, ArrowLeft, Camera, Mail, Building, Hash, Calendar, Phone,
  Save, Edit3, Loader2, CheckCircle, Award, TrendingUp, BarChart3,
  Shield, AlertTriangle, Upload, RefreshCw, GraduationCap, Clock,
  Key, Eye, EyeOff, Lock, History, ScanFace, Fingerprint, ChevronDown,
  ChevronUp, MapPin, X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { auth, dbGet, dbSet, storageUpload, storeFaceEmbedding } from '@/lib/firebase';
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { toast } from 'sonner';
import * as faceapi from 'face-api.js';
import { getBranchName, getBranchShortName } from '@/lib/sharedConstants';

interface AttendanceRecord {
  sessionId: string;
  sessionName: string;
  subject: string;
  date: string;
  time: string;
  markedAt: number;
  verificationMethod: string;
  facultyName?: string;
}

const StudentProfile = () => {
  const navigate = useNavigate();
  const { user, userData, setUserData } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [profileData, setProfileData] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState({
    totalSessions: 0,
    attended: 0,
    percentage: 0,
    streak: 0,
    rank: 0,
    totalStudents: 0
  });

  // Attendance history state
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Password change state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});

  // Photo capture state
  const [showPhotoCapture, setShowPhotoCapture] = useState(false);
  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [verificationStep, setVerificationStep] = useState<'verify' | 'capture' | 'success'>('verify');
  const [verificationStatus, setVerificationStatus] = useState<string>('');
  const [verificationProgress, setVerificationProgress] = useState(0);
  const [isVerifying, setIsVerifying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const verificationFramesRef = useRef<Float32Array[]>([]);
  const MATCH_THRESHOLD = 0.45;
  const VERIFICATION_FRAMES_REQUIRED = 3;

  // Editable fields
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    parentEmail: '',
    parentPhone: ''
  });

  useEffect(() => {
    if (!user) {
      navigate('/student-auth');
      return;
    }
    fetchProfileData();
    loadFaceModels();
    return () => stopCamera();
  }, [user, navigate]);

  const loadFaceModels = async () => {
    try {
      const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/model';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]);
      setModelsLoaded(true);
    } catch (error) {
      console.error('Failed to load face models:', error);
    }
  };

  const fetchProfileData = async () => {
    try {
      const student = await dbGet(`students/${user?.uid}`);
      if (student) {
        setProfileData(student);
        setFormData({
          name: student.name || '',
          phone: student.phone || '',
          parentEmail: student.parentEmail || '',
          parentPhone: student.parentPhone || ''
        });

        // Calculate attendance stats
        const sessionsData = await dbGet('attendance_sessions');
        if (sessionsData) {
          const sessions = Object.entries(sessionsData)
            .filter(([_, s]: [string, any]) => 
              s.branch === student.branch && s.year === student.year
            );
          
          let attended = 0;
          sessions.forEach(([_, session]: [string, any]) => {
            if (session.attendees && session.attendees[user?.uid]) {
              attended++;
            }
          });

          // Calculate rank
          const allStudents = await dbGet('students');
          let studentAttendance: { id: string; percentage: number }[] = [];
          
          if (allStudents) {
            Object.entries(allStudents).forEach(([id, s]: [string, any]) => {
              if (s.branch === student.branch && s.year === student.year) {
                let studentAttended = 0;
                sessions.forEach(([_, session]: [string, any]) => {
                  if (session.attendees && session.attendees[id]) {
                    studentAttended++;
                  }
                });
                const pct = sessions.length > 0 ? (studentAttended / sessions.length) * 100 : 0;
                studentAttendance.push({ id, percentage: pct });
              }
            });
          }

          studentAttendance.sort((a, b) => b.percentage - a.percentage);
          const rank = studentAttendance.findIndex(s => s.id === user?.uid) + 1;

          setAttendanceStats({
            totalSessions: sessions.length,
            attended,
            percentage: sessions.length > 0 ? Math.round((attended / sessions.length) * 100) : 0,
            streak: 0, // Would need more complex calculation
            rank: rank || 1,
            totalStudents: studentAttendance.length
          });
          // Fetch attendance history
          await fetchAttendanceHistory(student, sessionsData);
        }
      }
      setLoading(false);
    } catch (error) {
      console.error('Fetch profile error:', error);
      setLoading(false);
    }
  };

  // Fetch attendance history with details
  const fetchAttendanceHistory = async (student: any, sessionsData: any) => {
    setHistoryLoading(true);
    try {
      const history: AttendanceRecord[] = [];
      
      if (sessionsData) {
        const sortedSessions = Object.entries(sessionsData)
          .filter(([_, s]: [string, any]) => 
            s.branch === student.branch && s.year === student.year &&
            s.attendees && s.attendees[user?.uid]
          )
          .sort(([_, a]: [string, any], [__, b]: [string, any]) => {
            const aTime = a.attendees[user?.uid]?.markedAt || a.createdAt;
            const bTime = b.attendees[user?.uid]?.markedAt || b.createdAt;
            return bTime - aTime;
          });

        for (const [sessionId, session] of sortedSessions as [string, any][]) {
          const attendeeData = session.attendees[user?.uid];
          const sessionDate = new Date(session.createdAt);
          
          history.push({
            sessionId,
            sessionName: session.name || session.subject || 'Session',
            subject: session.subject || 'General',
            date: sessionDate.toLocaleDateString('en-IN', { 
              day: '2-digit', 
              month: 'short', 
              year: 'numeric' 
            }),
            time: sessionDate.toLocaleTimeString('en-IN', { 
              hour: '2-digit', 
              minute: '2-digit' 
            }),
            markedAt: attendeeData.markedAt || session.createdAt,
            verificationMethod: attendeeData.verificationMethod || 'Manual',
            facultyName: session.facultyName
          });
        }
      }
      
      setAttendanceHistory(history);
    } catch (error) {
      console.error('Fetch attendance history error:', error);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Password validation
  const validatePassword = (password: string): string[] => {
    const errors: string[] = [];
    if (password.length < 8) errors.push('At least 8 characters');
    if (!/[A-Z]/.test(password)) errors.push('One uppercase letter');
    if (!/[a-z]/.test(password)) errors.push('One lowercase letter');
    if (!/[0-9]/.test(password)) errors.push('One number');
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) errors.push('One special character');
    return errors;
  };

  // Handle password change
  const handlePasswordChange = async () => {
    // Reset errors
    setPasswordErrors({});
    
    // Validate current password
    if (!passwordData.currentPassword) {
      setPasswordErrors(prev => ({ ...prev, currentPassword: 'Current password is required' }));
      return;
    }

    // Validate new password
    const newPasswordErrors = validatePassword(passwordData.newPassword);
    if (newPasswordErrors.length > 0) {
      setPasswordErrors(prev => ({ 
        ...prev, 
        newPassword: `Password must have: ${newPasswordErrors.join(', ')}` 
      }));
      return;
    }

    // Check password match
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordErrors(prev => ({ ...prev, confirmPassword: 'Passwords do not match' }));
      return;
    }

    // Check same as current
    if (passwordData.currentPassword === passwordData.newPassword) {
      setPasswordErrors(prev => ({ ...prev, newPassword: 'New password must be different from current' }));
      return;
    }

    setChangingPassword(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email) {
        toast.error('User not authenticated');
        return;
      }

      // Re-authenticate user
      const credential = EmailAuthProvider.credential(currentUser.email, passwordData.currentPassword);
      await reauthenticateWithCredential(currentUser, credential);

      // Update password
      await updatePassword(currentUser, passwordData.newPassword);

      // Update password changed timestamp
      await dbSet(`students/${user?.uid}/passwordChangedAt`, Date.now());

      toast.success('Password changed successfully!');
      setShowPasswordModal(false);
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error: any) {
      console.error('Password change error:', error);
      if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        setPasswordErrors(prev => ({ ...prev, currentPassword: 'Current password is incorrect' }));
      } else if (error.code === 'auth/weak-password') {
        setPasswordErrors(prev => ({ ...prev, newPassword: 'Password is too weak' }));
      } else {
        toast.error('Failed to change password. Please try again.');
      }
    } finally {
      setChangingPassword(false);
    }
  };

  // Get verification method icon and color
  const getVerificationMethodDetails = (method: string) => {
    switch (method.toLowerCase()) {
      case 'face':
      case 'face_recognition':
        return { icon: ScanFace, color: 'text-primary', bg: 'bg-primary/10', label: 'Face Recognition' };
      case 'biometric':
      case 'fingerprint':
        return { icon: Fingerprint, color: 'text-success', bg: 'bg-success/10', label: 'Biometric' };
      case 'qr':
      case 'qr_code':
        return { icon: Hash, color: 'text-warning', bg: 'bg-warning/10', label: 'QR Code' };
      default:
        return { icon: CheckCircle, color: 'text-muted-foreground', bg: 'bg-muted', label: 'Manual' };
    }
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 }
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        setCameraActive(true);
      }
    } catch (error) {
      console.error('Camera error:', error);
      toast.error('Unable to access camera');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  // Calculate Euclidean distance for face matching
  const calculateDistance = (descriptor1: number[] | Float32Array, descriptor2: number[] | Float32Array): number => {
    let sum = 0;
    for (let i = 0; i < descriptor1.length; i++) {
      const diff = descriptor1[i] - descriptor2[i];
      sum += diff * diff;
    }
    return Math.sqrt(sum);
  };

  // Verify current user's face before allowing photo update
  const verifyIdentity = async () => {
    if (!videoRef.current || !modelsLoaded || !profileData?.faceDescriptor) {
      // If no existing face data, skip verification
      if (!profileData?.faceDescriptor) {
        setVerificationStep('capture');
        setVerificationStatus('No existing face data - proceeding to capture');
        return;
      }
      toast.error('Camera or face recognition not ready');
      return;
    }

    setIsVerifying(true);
    setVerificationStatus('Detecting your face...');
    setVerificationProgress(0);
    verificationFramesRef.current = [];

    try {
      const video = videoRef.current;
      let framesCollected = 0;
      let matchedFrames = 0;

      // Collect multiple frames for anti-spoof
      for (let i = 0; i < VERIFICATION_FRAMES_REQUIRED; i++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        
        const detection = await faceapi
          .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.6 }))
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (detection) {
          verificationFramesRef.current.push(detection.descriptor);
          framesCollected++;
          
          const distance = calculateDistance(detection.descriptor, profileData.faceDescriptor);
          if (distance < MATCH_THRESHOLD) {
            matchedFrames++;
          }
          
          setVerificationProgress(((i + 1) / VERIFICATION_FRAMES_REQUIRED) * 100);
          setVerificationStatus(`Verifying identity... ${i + 1}/${VERIFICATION_FRAMES_REQUIRED}`);
        } else {
          setVerificationStatus('Face not detected - keep your face in frame');
          i--; // Retry this frame
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }

      // Check if majority of frames matched
      if (matchedFrames >= Math.ceil(VERIFICATION_FRAMES_REQUIRED / 2)) {
        const avgDistance = verificationFramesRef.current.reduce((sum, desc) => 
          sum + calculateDistance(desc, profileData.faceDescriptor), 0
        ) / verificationFramesRef.current.length;
        
        const confidence = Math.max(0, Math.round((1 - avgDistance / MATCH_THRESHOLD) * 100));
        
        setVerificationStatus(`Identity verified (${confidence}% confidence)`);
        setVerificationStep('capture');
        toast.success('Identity verified! You can now update your photo.');
      } else {
        setVerificationStatus('Verification failed - face does not match');
        toast.error('Face verification failed. Your face does not match the registered photo.');
        verificationFramesRef.current = [];
      }
    } catch (error) {
      console.error('Verification error:', error);
      setVerificationStatus('Verification error - please try again');
      toast.error('Face verification failed');
    } finally {
      setIsVerifying(false);
    }
  };

  const captureNewPhoto = async () => {
    if (!videoRef.current || !canvasRef.current || !modelsLoaded) {
      toast.error('Camera or face recognition not ready');
      return;
    }

    setCapturingPhoto(true);
    setVerificationStatus('Capturing new photo...');
    
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');

      if (!context) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0);

      // Detect face and get descriptor
      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.6 }))
        .withFaceLandmarks()
        .withFaceDescriptor();

      if (!detection) {
        toast.error('No face detected. Please try again.');
        setCapturingPhoto(false);
        return;
      }

      setVerificationStatus('Processing face data...');
      const descriptor = Array.from(detection.descriptor);
      const photoDataUrl = canvas.toDataURL('image/jpeg', 0.8);

      // Upload photo
      setVerificationStatus('Uploading photo...');
      const photoBlob = await fetch(photoDataUrl).then(r => r.blob());
      const photoURL = await storageUpload(`student_photos/${user?.uid}.jpg`, photoBlob);

      // Update face embedding
      setVerificationStatus('Updating face recognition data...');
      await storeFaceEmbedding(user?.uid!, descriptor, {
        name: profileData.name,
        rollNumber: profileData.rollNumber
      });

      // Update profile with both photoURL and local photoData
      await dbSet(`students/${user?.uid}/photoURL`, photoURL);
      await dbSet(`students/${user?.uid}/photoData`, photoDataUrl);
      await dbSet(`students/${user?.uid}/faceDescriptor`, descriptor);
      await dbSet(`students/${user?.uid}/faceUpdatedAt`, Date.now());

      setProfileData((prev: any) => ({ ...prev, photoURL, photoData: photoDataUrl, faceDescriptor: descriptor }));
      setVerificationStep('success');
      setVerificationStatus('Photo updated successfully!');
      toast.success('Photo and face data updated successfully!');
      
      // Auto close after success
      setTimeout(() => {
        setShowPhotoCapture(false);
        stopCamera();
        resetPhotoCapture();
      }, 2000);
    } catch (error) {
      console.error('Photo capture error:', error);
      toast.error('Failed to update photo');
      setVerificationStatus('Update failed - please try again');
    } finally {
      setCapturingPhoto(false);
    }
  };

  const resetPhotoCapture = () => {
    setVerificationStep('verify');
    setVerificationStatus('');
    setVerificationProgress(0);
    verificationFramesRef.current = [];
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await dbSet(`students/${user?.uid}/name`, formData.name);
      await dbSet(`students/${user?.uid}/phone`, formData.phone);
      await dbSet(`students/${user?.uid}/parentEmail`, formData.parentEmail);
      await dbSet(`students/${user?.uid}/parentPhone`, formData.parentPhone);
      await dbSet(`students/${user?.uid}/updatedAt`, Date.now());

      setProfileData((prev: any) => ({
        ...prev,
        ...formData
      }));

      setUserData({ ...userData, ...formData });
      toast.success('Profile updated successfully!');
      setEditing(false);
    } catch (error) {
      console.error('Save error:', error);
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const getAttendanceColor = (percentage: number) => {
    if (percentage >= 90) return 'text-success';
    if (percentage >= 75) return 'text-warning';
    return 'text-destructive';
  };

  const getAttendanceBg = (percentage: number) => {
    if (percentage >= 90) return 'bg-success/10 border-success/30';
    if (percentage >= 75) return 'bg-warning/10 border-warning/30';
    return 'bg-destructive/10 border-destructive/30';
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading profile...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card/95 backdrop-blur-xl border-b border-border/50 sticky top-0 z-40">
        <div className="container mx-auto px-4 lg:px-6">
          <div className="flex items-center justify-between h-16">
            <button
              onClick={() => navigate('/student-dashboard')}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="hidden sm:inline">Back to Dashboard</span>
            </button>
            <h1 className="text-lg font-bold text-foreground">My Profile</h1>
            <div className="w-20" />
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 lg:px-6 py-6 max-w-4xl">
        {/* Profile Header Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-3xl p-6 lg:p-8 mb-6 border border-border/50"
        >
          <div className="flex flex-col md:flex-row items-center gap-6">
            {/* Profile Photo */}
            <div className="relative group">
              <div className="w-32 h-32 rounded-2xl overflow-hidden bg-muted border-4 border-primary/20">
                {(profileData?.photoURL || profileData?.photoData) ? (
                  <img 
                    src={profileData.photoURL || profileData.photoData} 
                    alt={profileData.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-primary">
                    <User className="w-16 h-16 text-white" />
                  </div>
                )}
              </div>
              <button
                onClick={() => {
                  setShowPhotoCapture(true);
                  resetPhotoCapture();
                  startCamera();
                }}
                className="absolute -bottom-2 -right-2 w-10 h-10 bg-primary text-primary-foreground rounded-xl flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
              >
                <Camera className="w-5 h-5" />
              </button>
            </div>

            {/* Profile Info */}
            <div className="flex-1 text-center md:text-left">
              <div className="flex items-center gap-3 justify-center md:justify-start mb-2">
                <h2 className="text-2xl font-bold text-foreground">{profileData?.name}</h2>
                {attendanceStats.percentage >= 75 && (
                  <div className="w-6 h-6 bg-success/10 rounded-full flex items-center justify-center">
                    <CheckCircle className="w-4 h-4 text-success" />
                  </div>
                )}
              </div>
              <p className="text-muted-foreground mb-1">{profileData?.email}</p>
              <div className="flex items-center gap-4 justify-center md:justify-start text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Hash className="w-4 h-4" />
                  {profileData?.rollNumber}
                </span>
                <span className="flex items-center gap-1">
                  <Building className="w-4 h-4" />
                  {profileData?.branch}
                </span>
                <span className="flex items-center gap-1">
                  <GraduationCap className="w-4 h-4" />
                  {profileData?.year}
                </span>
              </div>
            </div>

            {/* Quick Stats */}
            <div className={`px-6 py-4 rounded-2xl border ${getAttendanceBg(attendanceStats.percentage)}`}>
              <p className={`text-4xl font-bold ${getAttendanceColor(attendanceStats.percentage)}`}>
                {attendanceStats.percentage}%
              </p>
              <p className="text-sm text-muted-foreground text-center">Attendance</p>
            </div>
          </div>
        </motion.div>

        {/* Stats Grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Sessions Attended', value: attendanceStats.attended, icon: CheckCircle, color: 'text-success' },
            { label: 'Total Sessions', value: attendanceStats.totalSessions, icon: Calendar, color: 'text-primary' },
            { label: 'Class Rank', value: `#${attendanceStats.rank}`, icon: Award, color: 'text-warning' },
            { label: 'Students in Class', value: attendanceStats.totalStudents, icon: TrendingUp, color: 'text-secondary' }
          ].map((stat, index) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
              className="glass rounded-2xl p-5 border border-border/50"
            >
              <div className="flex items-center gap-3 mb-3">
                <div className={`p-2 rounded-xl bg-muted/50`}>
                  <stat.icon className={`w-5 h-5 ${stat.color}`} />
                </div>
              </div>
              <p className="text-2xl font-bold text-foreground">{stat.value}</p>
              <p className="text-sm text-muted-foreground">{stat.label}</p>
            </motion.div>
          ))}
        </div>

        {/* Profile Details */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="glass rounded-3xl p-6 lg:p-8 border border-border/50"
        >
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
              <User className="w-5 h-5 text-primary" />
              Profile Details
            </h3>
            {!editing ? (
              <Button variant="outline" onClick={() => setEditing(true)} className="rounded-xl">
                <Edit3 className="w-4 h-4 mr-2" />
                Edit
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setEditing(false)} className="rounded-xl">
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={saving} className="bg-gradient-primary rounded-xl">
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                  Save
                </Button>
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Full Name */}
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Full Name</label>
              {editing ? (
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="h-12 bg-muted/50 rounded-xl"
                />
              ) : (
                <p className="text-foreground font-medium">{profileData?.name}</p>
              )}
            </div>

            {/* Email (Read-only) */}
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Email Address</label>
              <p className="text-foreground font-medium flex items-center gap-2">
                <Mail className="w-4 h-4 text-muted-foreground" />
                {profileData?.email}
              </p>
            </div>

            {/* Roll Number (Read-only) */}
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Roll Number</label>
              <p className="text-foreground font-medium flex items-center gap-2">
                <Hash className="w-4 h-4 text-muted-foreground" />
                {profileData?.rollNumber}
              </p>
            </div>

            {/* Branch (Read-only) */}
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Branch</label>
              <p className="text-foreground font-medium flex items-center gap-2">
                <Building className="w-4 h-4 text-muted-foreground" />
                {profileData?.branch}
              </p>
            </div>

            {/* Phone */}
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Phone Number</label>
              {editing ? (
                <Input
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="Enter phone number"
                  className="h-12 bg-muted/50 rounded-xl"
                />
              ) : (
                <p className="text-foreground font-medium flex items-center gap-2">
                  <Phone className="w-4 h-4 text-muted-foreground" />
                  {profileData?.phone || 'Not set'}
                </p>
              )}
            </div>

            {/* Parent Email */}
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Parent/Guardian Email</label>
              {editing ? (
                <Input
                  value={formData.parentEmail}
                  onChange={(e) => setFormData({ ...formData, parentEmail: e.target.value })}
                  className="h-12 bg-muted/50 rounded-xl"
                />
              ) : (
                <p className="text-foreground font-medium">{profileData?.parentEmail || 'Not set'}</p>
              )}
            </div>

            {/* Parent Phone */}
            <div className="md:col-span-2">
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Parent/Guardian Phone</label>
              {editing ? (
                <Input
                  value={formData.parentPhone}
                  onChange={(e) => setFormData({ ...formData, parentPhone: e.target.value })}
                  placeholder="Enter parent phone number"
                  className="h-12 bg-muted/50 rounded-xl max-w-md"
                />
              ) : (
                <p className="text-foreground font-medium">{profileData?.parentPhone || 'Not set'}</p>
              )}
            </div>
          </div>
        </motion.div>

        {/* Face Recognition Status */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="glass rounded-3xl p-6 mt-6 border border-border/50"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                profileData?.faceDescriptor ? 'bg-success/10' : 'bg-warning/10'
              }`}>
                <Shield className={`w-6 h-6 ${profileData?.faceDescriptor ? 'text-success' : 'text-warning'}`} />
              </div>
              <div>
                <h4 className="font-bold text-foreground">Face Recognition</h4>
                <p className="text-sm text-muted-foreground">
                  {profileData?.faceDescriptor 
                    ? 'Your face data is registered for attendance verification'
                    : 'Face data not registered - update your photo to enable'}
                </p>
              </div>
            </div>
            {profileData?.faceDescriptor && (
              <div className="flex items-center gap-2 text-success">
                <CheckCircle className="w-5 h-5" />
                <span className="text-sm font-medium">Active</span>
              </div>
            )}
          </div>
          {profileData?.faceUpdatedAt && (
            <p className="text-xs text-muted-foreground mt-3 ml-16">
              Last updated: {new Date(profileData.faceUpdatedAt).toLocaleDateString()}
            </p>
          )}
        </motion.div>

        {/* Security & Password Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="glass rounded-3xl p-6 mt-6 border border-border/50"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-warning/10 flex items-center justify-center">
                <Key className="w-6 h-6 text-warning" />
              </div>
              <div>
                <h4 className="font-bold text-foreground">Account Security</h4>
                <p className="text-sm text-muted-foreground">
                  Manage your password and security settings
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => setShowPasswordModal(true)}
              className="rounded-xl"
            >
              <Lock className="w-4 h-4 mr-2" />
              Change Password
            </Button>
          </div>
          {profileData?.passwordChangedAt && (
            <p className="text-xs text-muted-foreground mt-3 ml-16">
              Last changed: {new Date(profileData.passwordChangedAt).toLocaleDateString()}
            </p>
          )}
        </motion.div>

        {/* Attendance History Timeline */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="glass rounded-3xl p-6 mt-6 border border-border/50"
        >
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
              <History className="w-5 h-5 text-primary" />
              Attendance History
            </h3>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="w-4 h-4" />
              {attendanceHistory.length} sessions
            </div>
          </div>

          {historyLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : attendanceHistory.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 mx-auto rounded-full bg-muted/50 flex items-center justify-center mb-4">
                <Calendar className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground">No attendance records yet</p>
              <p className="text-sm text-muted-foreground mt-1">Your attendance history will appear here</p>
            </div>
          ) : (
            <div className="space-y-1">
              {/* Timeline */}
              <div className="relative">
                {/* Timeline Line */}
                <div className="absolute left-6 top-4 bottom-4 w-0.5 bg-border" />

                {/* Timeline Items */}
                <AnimatePresence>
                  {(showAllHistory ? attendanceHistory : attendanceHistory.slice(0, 5)).map((record, index) => {
                    const methodDetails = getVerificationMethodDetails(record.verificationMethod);
                    const MethodIcon = methodDetails.icon;
                    const markedTime = new Date(record.markedAt);
                    
                    return (
                      <motion.div
                        key={record.sessionId}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        transition={{ delay: index * 0.05 }}
                        className="relative flex items-start gap-4 py-3"
                      >
                        {/* Timeline Dot */}
                        <div className={`relative z-10 w-12 h-12 rounded-xl ${methodDetails.bg} flex items-center justify-center flex-shrink-0`}>
                          <MethodIcon className={`w-5 h-5 ${methodDetails.color}`} />
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="font-semibold text-foreground truncate">
                                {record.subject}
                              </h4>
                              <p className="text-sm text-muted-foreground">
                                {record.sessionName}
                              </p>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-sm font-medium text-foreground">{record.date}</p>
                              <p className="text-xs text-muted-foreground">{record.time}</p>
                            </div>
                          </div>
                          
                          {/* Details Row */}
                          <div className="flex flex-wrap items-center gap-3 mt-2">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${methodDetails.bg} ${methodDetails.color}`}>
                              <MethodIcon className="w-3 h-3" />
                              {methodDetails.label}
                            </span>
                            <span className="text-xs text-muted-foreground flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Marked at {markedTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {record.facultyName && (
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <User className="w-3 h-3" />
                                {record.facultyName}
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>

              {/* Show More/Less Button */}
              {attendanceHistory.length > 5 && (
                <div className="pt-4 mt-4 border-t border-border">
                  <Button
                    variant="ghost"
                    onClick={() => setShowAllHistory(!showAllHistory)}
                    className="w-full rounded-xl text-primary hover:text-primary"
                  >
                    {showAllHistory ? (
                      <>
                        <ChevronUp className="w-4 h-4 mr-2" />
                        Show Less
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4 mr-2" />
                        Show All ({attendanceHistory.length} records)
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </main>

      {/* Password Change Modal */}
      <AnimatePresence>
        {showPasswordModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-md bg-card rounded-3xl shadow-2xl overflow-hidden border border-border"
            >
              <div className="p-6 border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                    <Lock className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-bold text-foreground">Change Password</h3>
                    <p className="text-sm text-muted-foreground">Secure your account</p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setShowPasswordModal(false);
                    setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
                    setPasswordErrors({});
                  }}
                  className="rounded-xl"
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>

              <div className="p-6 space-y-4">
                {/* Current Password */}
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Current Password</label>
                  <div className="relative">
                    <Input
                      type={showCurrentPassword ? 'text' : 'password'}
                      value={passwordData.currentPassword}
                      onChange={(e) => {
                        setPasswordData({ ...passwordData, currentPassword: e.target.value });
                        setPasswordErrors(prev => ({ ...prev, currentPassword: undefined }));
                      }}
                      placeholder="Enter current password"
                      className={`h-12 bg-muted/50 rounded-xl pr-12 ${passwordErrors.currentPassword ? 'border-destructive' : ''}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showCurrentPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {passwordErrors.currentPassword && (
                    <p className="text-sm text-destructive mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      {passwordErrors.currentPassword}
                    </p>
                  )}
                </div>

                {/* New Password */}
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">New Password</label>
                  <div className="relative">
                    <Input
                      type={showNewPassword ? 'text' : 'password'}
                      value={passwordData.newPassword}
                      onChange={(e) => {
                        setPasswordData({ ...passwordData, newPassword: e.target.value });
                        setPasswordErrors(prev => ({ ...prev, newPassword: undefined }));
                      }}
                      placeholder="Enter new password"
                      className={`h-12 bg-muted/50 rounded-xl pr-12 ${passwordErrors.newPassword ? 'border-destructive' : ''}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showNewPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {passwordErrors.newPassword && (
                    <p className="text-sm text-destructive mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      {passwordErrors.newPassword}
                    </p>
                  )}
                  {/* Password strength indicator */}
                  {passwordData.newPassword && !passwordErrors.newPassword && (
                    <div className="mt-2 space-y-1">
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((level) => {
                          const strength = 5 - validatePassword(passwordData.newPassword).length;
                          return (
                            <div
                              key={level}
                              className={`h-1.5 flex-1 rounded-full transition-colors ${
                                level <= strength
                                  ? strength >= 4 ? 'bg-success' : strength >= 3 ? 'bg-warning' : 'bg-destructive'
                                  : 'bg-muted'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <p className={`text-xs ${
                        validatePassword(passwordData.newPassword).length === 0 ? 'text-success' :
                        validatePassword(passwordData.newPassword).length <= 2 ? 'text-warning' : 'text-muted-foreground'
                      }`}>
                        {validatePassword(passwordData.newPassword).length === 0 ? 'Strong password!' :
                         `Missing: ${validatePassword(passwordData.newPassword).join(', ')}`}
                      </p>
                    </div>
                  )}
                </div>

                {/* Confirm Password */}
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Confirm New Password</label>
                  <div className="relative">
                    <Input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={passwordData.confirmPassword}
                      onChange={(e) => {
                        setPasswordData({ ...passwordData, confirmPassword: e.target.value });
                        setPasswordErrors(prev => ({ ...prev, confirmPassword: undefined }));
                      }}
                      placeholder="Confirm new password"
                      className={`h-12 bg-muted/50 rounded-xl pr-12 ${passwordErrors.confirmPassword ? 'border-destructive' : ''}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {passwordErrors.confirmPassword && (
                    <p className="text-sm text-destructive mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      {passwordErrors.confirmPassword}
                    </p>
                  )}
                  {passwordData.confirmPassword && !passwordErrors.confirmPassword && passwordData.newPassword === passwordData.confirmPassword && (
                    <p className="text-sm text-success mt-1 flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" />
                      Passwords match
                    </p>
                  )}
                </div>

                {/* Security Notice */}
                <div className="flex items-start gap-3 p-4 bg-muted/50 rounded-xl">
                  <Shield className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-muted-foreground">
                    <p className="font-medium text-foreground mb-1">Password Requirements:</p>
                    <ul className="space-y-0.5">
                      <li>• At least 8 characters long</li>
                      <li>• One uppercase and lowercase letter</li>
                      <li>• One number and special character</li>
                    </ul>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex gap-3 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowPasswordModal(false);
                      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
                      setPasswordErrors({});
                    }}
                    className="flex-1 rounded-xl"
                    disabled={changingPassword}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handlePasswordChange}
                    disabled={changingPassword || !passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword}
                    className="flex-1 bg-gradient-primary rounded-xl"
                  >
                    {changingPassword ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Changing...
                      </>
                    ) : (
                      <>
                        <Key className="w-4 h-4 mr-2" />
                        Change Password
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Photo Capture Modal with Face Verification */}
      {showPhotoCapture && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.9, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            className="w-full max-w-lg bg-card rounded-3xl shadow-2xl overflow-hidden border border-border"
          >
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="font-bold text-foreground">Update Profile Photo</h3>
                <p className="text-xs text-muted-foreground">
                  {verificationStep === 'verify' && 'Step 1: Verify your identity'}
                  {verificationStep === 'capture' && 'Step 2: Capture new photo'}
                  {verificationStep === 'success' && 'Complete!'}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setShowPhotoCapture(false);
                  stopCamera();
                  resetPhotoCapture();
                }}
                className="rounded-xl"
              >
                <ArrowLeft className="w-5 h-5" />
              </Button>
            </div>

            {/* Progress Steps */}
            <div className="px-4 pt-4">
              <div className="flex items-center gap-2">
                <div className={`flex-1 h-2 rounded-full ${verificationStep === 'verify' ? 'bg-primary' : 'bg-success'}`} />
                <div className={`flex-1 h-2 rounded-full ${
                  verificationStep === 'capture' ? 'bg-primary' : 
                  verificationStep === 'success' ? 'bg-success' : 'bg-muted'
                }`} />
                <div className={`flex-1 h-2 rounded-full ${verificationStep === 'success' ? 'bg-success' : 'bg-muted'}`} />
              </div>
            </div>

            <div className="relative aspect-[4/3] bg-black mt-4">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              
              {/* Face Guide with Status Color */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className={`w-48 h-60 border-4 rounded-[60px] transition-colors ${
                  verificationStep === 'success' ? 'border-success' :
                  verificationStep === 'capture' ? 'border-primary' :
                  isVerifying ? 'border-warning animate-pulse' : 'border-primary/50'
                }`} />
              </div>

              {/* Verification Progress Overlay */}
              {isVerifying && (
                <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent">
                  <div className="h-2 bg-muted/30 rounded-full overflow-hidden mb-2">
                    <motion.div
                      className="h-full bg-primary"
                      initial={{ width: 0 }}
                      animate={{ width: `${verificationProgress}%` }}
                    />
                  </div>
                  <p className="text-white text-sm text-center">{verificationStatus}</p>
                </div>
              )}

              {/* Success Overlay */}
              {verificationStep === 'success' && (
                <div className="absolute inset-0 bg-success/20 flex items-center justify-center">
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="w-24 h-24 bg-success rounded-full flex items-center justify-center"
                  >
                    <CheckCircle className="w-12 h-12 text-white" />
                  </motion.div>
                </div>
              )}
            </div>

            <div className="p-4 space-y-3">
              {/* Status Message */}
              {verificationStatus && (
                <div className={`p-3 rounded-xl text-center text-sm ${
                  verificationStep === 'success' ? 'bg-success/10 text-success' :
                  verificationStatus.includes('failed') ? 'bg-destructive/10 text-destructive' :
                  'bg-muted/50 text-muted-foreground'
                }`}>
                  {verificationStatus}
                </div>
              )}

              {/* Instructions */}
              <p className="text-sm text-muted-foreground text-center">
                {verificationStep === 'verify' && 'First, verify your identity by looking at the camera'}
                {verificationStep === 'capture' && 'Identity verified! Now capture your new photo'}
                {verificationStep === 'success' && 'Your profile photo has been updated successfully!'}
              </p>

              {/* Security Notice */}
              {verificationStep === 'verify' && profileData?.faceDescriptor && (
                <div className="flex items-center gap-2 p-3 bg-primary/10 rounded-xl">
                  <Shield className="w-5 h-5 text-primary flex-shrink-0" />
                  <p className="text-xs text-muted-foreground">
                    Face verification required to prevent unauthorized photo changes
                  </p>
                </div>
              )}

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowPhotoCapture(false);
                    stopCamera();
                    resetPhotoCapture();
                  }}
                  className="flex-1 rounded-xl"
                  disabled={capturingPhoto || isVerifying}
                >
                  Cancel
                </Button>
                
                {verificationStep === 'verify' && (
                  <Button
                    onClick={verifyIdentity}
                    disabled={isVerifying || !cameraActive || !modelsLoaded}
                    className="flex-1 bg-gradient-primary rounded-xl"
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <Shield className="w-4 h-4 mr-2" />
                        Verify Identity
                      </>
                    )}
                  </Button>
                )}

                {verificationStep === 'capture' && (
                  <Button
                    onClick={captureNewPhoto}
                    disabled={capturingPhoto || !cameraActive || !modelsLoaded}
                    className="flex-1 bg-gradient-primary rounded-xl"
                  >
                    {capturingPhoto ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4 mr-2" />
                        Capture Photo
                      </>
                    )}
                  </Button>
                )}

                {verificationStep === 'success' && (
                  <Button
                    onClick={() => {
                      setShowPhotoCapture(false);
                      stopCamera();
                      resetPhotoCapture();
                    }}
                    className="flex-1 bg-success rounded-xl text-white"
                  >
                    <CheckCircle className="w-4 h-4 mr-2" />
                    Done
                  </Button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
};

export default StudentProfile;
