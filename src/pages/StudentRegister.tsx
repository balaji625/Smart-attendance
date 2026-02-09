import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  GraduationCap, Mail, Lock, User, Building, Hash, Users, 
  ArrowLeft, ArrowRight, Camera, Check, Eye, EyeOff, Upload,
  AlertCircle, Loader2, HelpCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AnimatedBackground from '@/components/AnimatedBackground';
import { registerUser, dbSet, dbGet } from '@/lib/firebase';
import { toast } from 'sonner';
import * as faceapi from 'face-api.js';
import EnterpriseCamera, { EnterpriseCameraRef } from '@/components/EnterpriseCamera';
import { BRANCH_OPTIONS, YEAR_OPTIONS } from '@/lib/sharedConstants';

const StudentRegister = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  
  // Form data
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    rollNumber: '',
    branch: 'CSE',
    year: '1st Year',
    parentEmail: '',
    adminEmail: ''
  });

  // Photo capture
  const [photoData, setPhotoData] = useState<string | null>(null);
  const [faceDescriptor, setFaceDescriptor] = useState<number[] | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [captureStatus, setCaptureStatus] = useState<'idle' | 'detecting' | 'success' | 'error'>('idle');
  const enterpriseCameraRef = useRef<EnterpriseCameraRef>(null);
  const [cameraKey, setCameraKey] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load face-api models
  useEffect(() => {
    loadModels();
    return () => {
      stopCamera();
    };
  }, []);

  const loadModels = async () => {
    setLoadingModels(true);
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
      toast.error('Failed to load face recognition. Photo capture disabled.');
    } finally {
      setLoadingModels(false);
    }
  };

  const startCamera = async () => {
    try {
      // Ensure camera component is mounted before calling its methods
      setCameraActive(true);
      await new Promise((resolve) => setTimeout(resolve, 0));

      const ok = await enterpriseCameraRef.current?.startCamera();
      if (ok) {
        setCaptureStatus('idle');
      } else {
        toast.error('Unable to access camera. Please check permissions.');
      }
    } catch (error) {
      console.error('Camera error:', error);
      toast.error('Unable to access camera. Please check permissions.');
    }
  };

  const stopCamera = () => {
    try {
      enterpriseCameraRef.current?.stopCamera();
    } catch {}
    setCameraActive(false);
  };

  const capturePhoto = async () => {
    if (!modelsLoaded) return;

    setCaptureStatus('detecting');

    try {
      const imageData = enterpriseCameraRef.current?.capturePhoto();
      if (!imageData) {
        setCaptureStatus('error');
        toast.error('Failed to capture photo. Please try again.');
        return;
      }

      const img = new Image();
      img.src = imageData;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const detection = await faceapi
        .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceDescriptor();

      if (detection) {
        const descriptor = Array.from(detection.descriptor);
        setFaceDescriptor(descriptor);
        setPhotoData(imageData);
        setCaptureStatus('success');
        stopCamera();
        toast.success('Face captured successfully!');
      } else {
        setFaceDescriptor(null);
        setPhotoData(null);
        setCaptureStatus('error');
        toast.error('No face detected. Please position your face clearly.');
      }
    } catch (error) {
      console.error('Capture error:', error);
      setCaptureStatus('error');
      toast.error('Failed to capture face. Please try again.');
    }
  };

  const retakePhoto = () => {
    setPhotoData(null);
    setFaceDescriptor(null);
    setCaptureStatus('idle');
    setCameraKey((k) => k + 1);
    setCameraActive(true);
    startCamera();
  };

  const validateStep = (currentStep: number): boolean => {
    const newErrors: Record<string, string> = {};

    if (currentStep === 1) {
      if (!formData.name.trim()) newErrors.name = 'Name is required';
      if (!formData.email.trim()) newErrors.email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        newErrors.email = 'Invalid email format';
      }
      if (!formData.password) newErrors.password = 'Password is required';
      else if (formData.password.length < 6) {
        newErrors.password = 'Password must be at least 6 characters';
      }
    }

    if (currentStep === 2) {
      if (!formData.rollNumber.trim()) newErrors.rollNumber = 'Roll number is required';
      if (!formData.parentEmail.trim()) newErrors.parentEmail = 'Parent email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.parentEmail)) {
        newErrors.parentEmail = 'Invalid email format';
      }
      if (!formData.adminEmail.trim()) newErrors.adminEmail = 'Admin email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.adminEmail)) {
        newErrors.adminEmail = 'Invalid email format';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const nextStep = () => {
    if (validateStep(step)) {
      setStep(step + 1);
      if (step === 2 && modelsLoaded) {
        startCamera();
      }
    }
  };

  const prevStep = () => {
    setStep(step - 1);
    stopCamera();
  };

  // Cache for admin data to avoid repeated fetches
  const adminCacheRef = useRef<{ data: any; timestamp: number } | null>(null);
  const ADMIN_CACHE_TTL = 60000; // 1 minute cache

  const handleSubmit = async () => {
    setLoading(true);
    try {
      // FAST PATH: Use cached admin data if available
      let adminsData;
      const now = Date.now();
      if (adminCacheRef.current && (now - adminCacheRef.current.timestamp) < ADMIN_CACHE_TTL) {
        adminsData = adminCacheRef.current.data;
      } else {
        adminsData = await dbGet('admins');
        adminCacheRef.current = { data: adminsData, timestamp: now };
      }

      const adminExists = adminsData && Object.values(adminsData).some(
        (admin: any) => admin.email.toLowerCase() === formData.adminEmail.toLowerCase()
      );

      if (!adminExists) {
        throw new Error('No institution found with this admin email. Please check with your administrator.');
      }

      // Register user with Firebase Auth
      const userCredential = await registerUser(formData.email, formData.password);
      const userId = userCredential.user.uid;

      // Store photo as data URL for profile display
      // Face descriptor stored in DB is used for attendance recognition
      const requestData = {
        name: formData.name,
        email: formData.email,
        rollNumber: formData.rollNumber,
        branch: formData.branch,
        year: formData.year,
        parentEmail: formData.parentEmail,
        adminEmail: formData.adminEmail.toLowerCase(),
        photoURL: photoData || '', // Store captured photo data URL for profile
        photoData: photoData || '', // Backup field
        faceDescriptor: faceDescriptor || [],
        status: 'pending',
        createdAt: Date.now()
      };

      // Single DB write - instant submission
      await dbSet(`registration_requests/${userId}`, requestData);

      toast.success('Registration submitted! Waiting for admin approval.');
      navigate('/student-auth');
    } catch (error: any) {
      console.error('Registration error:', error);
      let message = error.message || 'Registration failed';
      if (error.code === 'auth/email-already-in-use') {
        message = 'This email is already registered';
      }
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 py-12">
      <AnimatedBackground />
      
      {/* Decorative Orbs */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-primary/20 rounded-full blur-[100px] animate-pulse" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-secondary/20 rounded-full blur-[100px] animate-pulse" />
      </div>

      {/* Back Button */}
      <motion.button
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        onClick={() => navigate('/')}
        className="absolute top-6 left-6 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors z-10"
      >
        <ArrowLeft className="w-5 h-5" />
        <span>Back</span>
      </motion.button>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-lg relative z-10"
      >
        <div className="glass rounded-3xl p-8 shadow-card">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-gradient-to-br from-primary to-secondary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <GraduationCap className="w-10 h-10 text-white" />
            </div>
            <h2 className="text-2xl font-bold text-foreground mb-2">Student Registration</h2>
            <p className="text-muted-foreground text-sm">Create your account to access attendance system</p>
          </div>

          {/* Progress Steps */}
          <div className="flex items-center justify-center gap-2 mb-8">
            {[1, 2, 3].map((s) => (
              <React.Fragment key={s}>
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center font-bold transition-all ${
                    step >= s
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {step > s ? <Check className="w-5 h-5" /> : s}
                </div>
                {s < 3 && (
                  <div className={`w-12 h-1 rounded ${step > s ? 'bg-primary' : 'bg-muted'}`} />
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Step 1: Account Info */}
          {step === 1 && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <h3 className="text-lg font-semibold text-foreground mb-4">Account Information</h3>
              
              <div>
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Full Name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className={`h-14 pl-12 bg-muted/50 border-border/50 rounded-xl ${errors.name ? 'border-destructive' : ''}`}
                  />
                </div>
                {errors.name && <p className="text-destructive text-sm mt-1">{errors.name}</p>}
              </div>

              <div>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type="email"
                    placeholder="Email Address"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className={`h-14 pl-12 bg-muted/50 border-border/50 rounded-xl ${errors.email ? 'border-destructive' : ''}`}
                  />
                </div>
                {errors.email && <p className="text-destructive text-sm mt-1">{errors.email}</p>}
              </div>

              <div>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Create Password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className={`h-14 pl-12 pr-12 bg-muted/50 border-border/50 rounded-xl ${errors.password ? 'border-destructive' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {errors.password && <p className="text-destructive text-sm mt-1">{errors.password}</p>}
              </div>

              <Button onClick={nextStep} className="w-full h-14 bg-gradient-primary mt-6">
                Continue
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
            </motion.div>
          )}

          {/* Step 2: Academic Info */}
          {step === 2 && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <h3 className="text-lg font-semibold text-foreground mb-4">Academic Information</h3>
              
              <div>
                <div className="relative">
                  <Hash className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Roll Number"
                    value={formData.rollNumber}
                    onChange={(e) => setFormData({ ...formData, rollNumber: e.target.value })}
                    className={`h-14 pl-12 bg-muted/50 border-border/50 rounded-xl ${errors.rollNumber ? 'border-destructive' : ''}`}
                  />
                </div>
                {errors.rollNumber && <p className="text-destructive text-sm mt-1">{errors.rollNumber}</p>}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Branch</label>
                  <select
                    value={formData.branch}
                    onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                    className="w-full h-14 px-4 bg-muted/50 border border-border/50 rounded-xl text-foreground"
                  >
                    {BRANCH_OPTIONS.map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.shortName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium text-foreground mb-2 block">Year</label>
                  <select
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                    className="w-full h-14 px-4 bg-muted/50 border border-border/50 rounded-xl text-foreground"
                  >
                    {YEAR_OPTIONS.map((year) => (
                      <option key={year.id} value={year.id}>{year.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="relative">
                  <Users className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type="email"
                    placeholder="Parent/Guardian Email"
                    value={formData.parentEmail}
                    onChange={(e) => setFormData({ ...formData, parentEmail: e.target.value })}
                    className={`h-14 pl-12 bg-muted/50 border-border/50 rounded-xl ${errors.parentEmail ? 'border-destructive' : ''}`}
                  />
                </div>
                {errors.parentEmail && <p className="text-destructive text-sm mt-1">{errors.parentEmail}</p>}
              </div>

              <div>
                <div className="relative">
                  <Building className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type="email"
                    placeholder="Institution Admin Email"
                    value={formData.adminEmail}
                    onChange={(e) => setFormData({ ...formData, adminEmail: e.target.value })}
                    className={`h-14 pl-12 bg-muted/50 border-border/50 rounded-xl ${errors.adminEmail ? 'border-destructive' : ''}`}
                  />
                </div>
                {errors.adminEmail && <p className="text-destructive text-sm mt-1">{errors.adminEmail}</p>}
                <p className="text-xs text-muted-foreground mt-1">
                  Enter your institution admin's email for approval
                </p>
              </div>

              <div className="flex gap-3 mt-6">
                <Button variant="outline" onClick={prevStep} className="flex-1 h-14">
                  <ArrowLeft className="w-5 h-5 mr-2" />
                  Back
                </Button>
                <Button onClick={nextStep} className="flex-1 h-14 bg-gradient-primary">
                  Continue
                  <ArrowRight className="w-5 h-5 ml-2" />
                </Button>
              </div>
            </motion.div>
          )}

          {/* Step 3: Photo Capture */}
          {step === 3 && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <h3 className="text-lg font-semibold text-foreground mb-4">Face Registration</h3>
              <p className="text-muted-foreground text-sm mb-4">
                <span className="text-destructive font-medium">* Required:</span> Capture your face for attendance verification
              </p>

              {loadingModels ? (
                <div className="text-center py-12">
                  <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
                  <p className="text-muted-foreground">Loading face recognition...</p>
                </div>
              ) : !photoData ? (
                <div className="space-y-4">
                  <div className="relative aspect-[4/3] bg-muted rounded-2xl overflow-hidden">
                    {/* Keep EnterpriseCamera mounted so ref is always available */}
                    <EnterpriseCamera
                      key={cameraKey}
                      ref={enterpriseCameraRef}
                      autoStart={false}
                      showPreview={true}
                      facingMode="user"
                      onCapture={() => {}}
                      className="w-full h-full"
                    />

                    {!cameraActive && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-muted/60 backdrop-blur-sm">
                        <Camera className="w-16 h-16 text-muted-foreground mb-4" />
                        <p className="text-muted-foreground">Camera preview</p>
                      </div>
                    )}

                    {cameraActive && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className={`w-48 h-60 border-4 rounded-[40%] ${
                          captureStatus === 'detecting' ? 'border-warning animate-pulse' :
                          captureStatus === 'success' ? 'border-success' :
                          captureStatus === 'error' ? 'border-destructive' :
                          'border-primary/50'
                        }`} />
                      </div>
                    )}
                  </div>

                  {!cameraActive ? (
                    <Button
                      onClick={startCamera}
                      disabled={!modelsLoaded}
                      className="w-full h-14 bg-gradient-primary"
                    >
                      <Camera className="w-5 h-5 mr-2" />
                      Start Camera
                    </Button>
                  ) : (
                    <Button
                      onClick={capturePhoto}
                      disabled={captureStatus === 'detecting'}
                      className="w-full h-14 bg-success hover:bg-success/90"
                    >
                      {captureStatus === 'detecting' ? (
                        <>
                          <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                          Detecting Face...
                        </>
                      ) : (
                        <>
                          <Camera className="w-5 h-5 mr-2" />
                          Capture Photo
                        </>
                      )}
                    </Button>
                  )}

                  {/* Mandatory photo warning */}
                  <div className="flex items-center gap-2 p-3 bg-warning/10 rounded-xl border border-warning/30">
                    <AlertCircle className="w-5 h-5 text-warning flex-shrink-0" />
                    <p className="text-sm text-warning">
                      Photo capture is mandatory for registration.
                    </p>
                  </div>

                  {/* Camera Diagnostics Link - Prominent when errors occur */}
                  <Button
                    variant={captureStatus === 'error' || !cameraActive ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => navigate('/camera-diagnostics')}
                    className={`w-full ${
                      captureStatus === 'error'
                        ? 'bg-warning text-warning-foreground hover:bg-warning/90 animate-pulse'
                        : !cameraActive
                        ? 'bg-muted text-foreground hover:bg-muted/80 border border-border'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <HelpCircle className="w-4 h-4 mr-2" />
                    {captureStatus === 'error' ? '⚠️ Camera Issue? Run Diagnostics Now' : 'Having camera issues? Run Diagnostics'}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="relative aspect-[4/3] bg-muted rounded-2xl overflow-hidden">
                    <img src={photoData} alt="Captured" className="w-full h-full object-cover" />
                    <div className="absolute top-4 right-4 bg-success text-white px-3 py-1 rounded-full text-sm flex items-center gap-1">
                      <Check className="w-4 h-4" />
                      Face Detected
                    </div>
                  </div>
                  <Button variant="outline" onClick={retakePhoto} className="w-full h-12">
                    <Camera className="w-4 h-4 mr-2" />
                    Retake Photo
                  </Button>
                </div>
              )}

              {captureStatus === 'error' && (
                <div className="flex items-center gap-2 p-3 bg-destructive/10 rounded-xl">
                  <AlertCircle className="w-5 h-5 text-destructive" />
                  <p className="text-sm text-destructive">
                    Face not detected. Please ensure good lighting and face the camera.
                  </p>
                </div>
              )}

              <div className="flex gap-3 mt-6">
                <Button variant="outline" onClick={prevStep} className="flex-1 h-14">
                  <ArrowLeft className="w-5 h-5 mr-2" />
                  Back
                </Button>
                <Button
                  onClick={handleSubmit}
                  disabled={loading || !photoData || !faceDescriptor}
                  className="flex-1 h-14 bg-gradient-primary"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Check className="w-5 h-5 mr-2" />
                      Submit Registration
                    </>
                  )}
                </Button>
              </div>

              {!photoData && (
                <p className="text-xs text-destructive text-center mt-4">
                  ⚠️ You must capture your photo to complete registration.
                </p>
              )}
            </motion.div>
          )}

          {/* Login Link */}
          <div className="mt-6 text-center">
            <p className="text-muted-foreground text-sm">
              Already have an account?{' '}
              <button
                onClick={() => navigate('/student-auth')}
                className="text-primary font-semibold hover:underline"
              >
                Sign In
              </button>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default StudentRegister;
