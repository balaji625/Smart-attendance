import React, { useRef, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Camera, AlertCircle, CheckCircle, Loader2, RefreshCw, 
  X, Shield, Eye, Scan, User, HelpCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFaceRecognition, MatchResult } from '@/hooks/useFaceRecognition';
import EnterpriseCamera, { EnterpriseCameraRef } from '@/components/EnterpriseCamera';

interface FaceRecognitionScannerProps {
  onMatch: (result: MatchResult) => void;
  onClose: () => void;
  userId?: string; // If provided, only match against this specific user
  autoStart?: boolean;
}

const FaceRecognitionScanner: React.FC<FaceRecognitionScannerProps> = ({
  onMatch,
  onClose,
  userId,
  autoStart = true
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const enterpriseCameraRef = useRef<EnterpriseCameraRef>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState<'idle' | 'detecting' | 'verifying' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('Initializing face recognition...');
  const [frameCount, setFrameCount] = useState(0);
  const [faceBox, setFaceBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [useEnterpriseCamera, setUseEnterpriseCamera] = useState(true);
  const [cameraError, setCameraError] = useState(false);

  const {
    modelsLoaded,
    loading: modelsLoading,
    loadStoredEmbeddings,
    findMatch,
    detectFace,
    resetAntiSpoof,
    ANTI_SPOOF_FRAMES_REQUIRED
  } = useFaceRecognition();

  // Start camera (EnterpriseCamera is primary)
  const startCamera = useCallback(async () => {
    try {
      if (enterpriseCameraRef.current) {
        const ok = await enterpriseCameraRef.current.startCamera();
        if (ok) {
          setCameraActive(true);
          setCameraError(false);
          setMessage('Camera ready. Position your face in the frame.');
          setStatus('idle');
          return;
        }
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 }
        }
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        try {
          await videoRef.current.play();
        } catch {
          // ignore autoplay restrictions
        }
        setCameraActive(true);
        setCameraError(false);
        setMessage('Camera ready. Position your face in the frame.');
        setStatus('idle');
      }
    } catch (error) {
      console.error('Camera error:', error);
      setCameraError(true);
      setUseEnterpriseCamera(true);
      setMessage('Camera permission required. Please allow camera access and try again.');
    }
  }, []);

  // Stop camera
  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (enterpriseCameraRef.current) {
      enterpriseCameraRef.current.stopCamera();
    }
    setCameraActive(false);
    setScanning(false);
  }, []);

  // Start face scanning
  const startScanning = useCallback(async () => {
    const activeVideo = useEnterpriseCamera
      ? enterpriseCameraRef.current?.getVideoElement()
      : videoRef.current;

    if (!cameraActive || !activeVideo || !modelsLoaded) return;

    setScanning(true);
    resetAntiSpoof();
    setFrameCount(0);
    setMessage('Scanning... Please look at the camera.');
    setStatus('detecting');

    // Refresh stored embeddings
    await loadStoredEmbeddings();

    let frameCounter = 0;
    
     scanIntervalRef.current = setInterval(async () => {
      const activeVideo = useEnterpriseCamera
        ? enterpriseCameraRef.current?.getVideoElement()
        : videoRef.current;

      if (!activeVideo || !cameraActive) return;

      try {
        // Detect face and update bounding box
        const detection = await detectFace(activeVideo);
        
          if (detection.detected && detection.box) {
            const video = activeVideo as HTMLVideoElement;
            const scaleX = video.clientWidth / video.videoWidth;
            const scaleY = video.clientHeight / video.videoHeight;
          
          setFaceBox({
            x: detection.box.x * scaleX,
            y: detection.box.y * scaleY,
            width: detection.box.width * scaleX,
            height: detection.box.height * scaleY
          });

          frameCounter++;
          setFrameCount(frameCounter);
          
          if (frameCounter >= ANTI_SPOOF_FRAMES_REQUIRED) {
            setStatus('verifying');
            setMessage('Verifying identity...');
          }
        } else {
          setFaceBox(null);
          setMessage('No face detected. Position your face clearly.');
        }

        // Attempt match after collecting enough frames
        if (frameCounter >= ANTI_SPOOF_FRAMES_REQUIRED) {
          const result = await findMatch(activeVideo, true);
          
          if (result.antiSpoofPassed) {
            if (result.matched) {
              // Check if matching specific user or any user
              if (!userId || result.userId === userId) {
                setStatus('success');
                setMessage(`Verified: ${result.metadata?.name || 'User'} (${result.confidence}% match)`);
                stopCamera();
                setTimeout(() => onMatch(result), 500);
                return;
              } else {
                setMessage('Face does not match your registered profile.');
                resetAntiSpoof();
                frameCounter = 0;
                setFrameCount(0);
              }
            } else {
              setMessage(result.message);
              resetAntiSpoof();
              frameCounter = 0;
              setFrameCount(0);
            }
          } else {
            setMessage(result.message);
            setStatus('detecting');
          }
        }
      } catch (error) {
        console.error('Scanning error:', error);
      }
    }, 200); // 5 FPS for scanning
  }, [cameraActive, modelsLoaded, findMatch, detectFace, loadStoredEmbeddings, resetAntiSpoof, stopCamera, onMatch, userId, ANTI_SPOOF_FRAMES_REQUIRED]);

  // Stop scanning
  const stopScanning = useCallback(() => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    setScanning(false);
    resetAntiSpoof();
    setFrameCount(0);
    setFaceBox(null);
    setStatus('idle');
    setMessage('Scanning stopped. Click Start to try again.');
  }, [resetAntiSpoof]);

  // Initialize on mount
  useEffect(() => {
    if (modelsLoaded && autoStart) {
      startCamera();
    }
  }, [modelsLoaded, autoStart, startCamera]);

  // Auto-start scanning when camera is ready
  useEffect(() => {
    if (cameraActive && modelsLoaded && !scanning && autoStart) {
      const timer = setTimeout(startScanning, 500);
      return () => clearTimeout(timer);
    }
  }, [cameraActive, modelsLoaded, scanning, autoStart, startScanning]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Handle enterprise camera capture for face recognition
  const handleEnterpriseCameraCapture = useCallback(async (imageData: string) => {
    if (!modelsLoaded) {
      setMessage('Face recognition models not loaded');
      return;
    }

    setStatus('verifying');
    setMessage('Verifying face...');

    try {
      // Create an image element from the captured data
      const img = new Image();
      img.src = imageData;
      await new Promise((resolve) => { img.onload = resolve; });

      // Use the image for face detection
      const detection = await detectFace(img as any);
      
      if (detection.detected) {
        const result = await findMatch(img as any);
        
        if (result.matched && result.antiSpoofPassed) {
          if (!userId || result.userId === userId) {
            setStatus('success');
            setMessage(`Verified: ${result.metadata?.name || 'User'} (${result.confidence}% match)`);
            setTimeout(() => onMatch(result), 500);
            return;
          }
        }
        setMessage('Face not recognized. Please try again.');
        setStatus('error');
      } else {
        setMessage('No face detected in the image.');
        setStatus('error');
      }
    } catch (error) {
      console.error('Face verification error:', error);
      setMessage('Verification failed. Please try again.');
      setStatus('error');
    }
  }, [modelsLoaded, detectFace, findMatch, userId, onMatch]);

  const getStatusColor = () => {
    switch (status) {
      case 'success': return 'border-success';
      case 'error': return 'border-destructive';
      case 'verifying': return 'border-warning';
      case 'detecting': return 'border-primary';
      default: return 'border-border';
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'success': return <CheckCircle className="w-6 h-6 text-success" />;
      case 'error': return <AlertCircle className="w-6 h-6 text-destructive" />;
      case 'verifying': return <Loader2 className="w-6 h-6 text-warning animate-spin" />;
      case 'detecting': return <Scan className="w-6 h-6 text-primary animate-pulse" />;
      default: return <Camera className="w-6 h-6 text-muted-foreground" />;
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="w-full max-w-lg bg-card rounded-3xl shadow-2xl overflow-hidden border border-border"
      >
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center justify-between bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-primary rounded-xl flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-foreground">Face Verification</h3>
              <p className="text-xs text-muted-foreground">Secure biometric authentication</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-xl">
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Camera View */}
        <div className="relative aspect-[4/3] bg-black">
          {modelsLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/50 z-10">
              <div className="text-center">
                <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-3" />
                <p className="text-foreground font-medium">Loading face recognition...</p>
              </div>
            </div>
          )}

          {/* EnterpriseCamera (primary) */}
          {useEnterpriseCamera ? (
            <EnterpriseCamera
              ref={enterpriseCameraRef}
              onCapture={handleEnterpriseCameraCapture}
              onClose={onClose}
              autoStart={false}
              showPreview={false}
              facingMode="user"
              hideControls={true}
              className="w-full h-full"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
            </>
          )}

          {/* Face Detection Overlay */}
          <div className="absolute inset-0 pointer-events-none">
            {/* Center Guide */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className={`w-56 h-72 border-4 rounded-[60px] ${getStatusColor()} transition-colors duration-300`}>
                {/* Corner Markers */}
                <div className="absolute -top-1 -left-1 w-8 h-8 border-t-4 border-l-4 border-inherit rounded-tl-3xl" />
                <div className="absolute -top-1 -right-1 w-8 h-8 border-t-4 border-r-4 border-inherit rounded-tr-3xl" />
                <div className="absolute -bottom-1 -left-1 w-8 h-8 border-b-4 border-l-4 border-inherit rounded-bl-3xl" />
                <div className="absolute -bottom-1 -right-1 w-8 h-8 border-b-4 border-r-4 border-inherit rounded-br-3xl" />
              </div>
            </div>

            {/* Face Bounding Box */}
            <AnimatePresence>
              {faceBox && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute border-2 border-success rounded-lg"
                  style={{
                    left: faceBox.x,
                    top: faceBox.y,
                    width: faceBox.width,
                    height: faceBox.height
                  }}
                >
                  <div className="absolute -top-6 left-0 bg-success text-white text-xs px-2 py-0.5 rounded">
                    Face Detected
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Anti-Spoof Progress */}
            {scanning && frameCount > 0 && (
              <div className="absolute top-4 left-4 right-4">
                <div className="bg-card/90 backdrop-blur rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-foreground font-medium flex items-center gap-2">
                      <Eye className="w-4 h-4" />
                      Liveness Check
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {Math.min(frameCount, ANTI_SPOOF_FRAMES_REQUIRED)}/{ANTI_SPOOF_FRAMES_REQUIRED}
                    </span>
                  </div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-r from-primary to-success"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min((frameCount / ANTI_SPOOF_FRAMES_REQUIRED) * 100, 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Status Bar */}
        <div className="p-4 bg-muted/30 border-t border-border">
          <div className="flex items-center gap-3 mb-4">
            {getStatusIcon()}
            <p className="text-sm text-foreground font-medium flex-1">{message}</p>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3">
            {!cameraActive ? (
              <Button
                onClick={startCamera}
                disabled={!modelsLoaded || modelsLoading}
                className="flex-1 bg-gradient-primary"
              >
                <Camera className="w-4 h-4 mr-2" />
                Start Camera
              </Button>
            ) : scanning ? (
              <Button
                onClick={stopScanning}
                variant="outline"
                className="flex-1"
              >
                <X className="w-4 h-4 mr-2" />
                Stop Scanning
              </Button>
            ) : (
              <Button
                onClick={startScanning}
                className="flex-1 bg-gradient-primary"
              >
                <Scan className="w-4 h-4 mr-2" />
                Start Scanning
              </Button>
            )}
            
            {status === 'error' && (
              <Button
                onClick={() => {
                  resetAntiSpoof();
                  setFrameCount(0);
                  startScanning();
                }}
                variant="outline"
                className="flex-1"
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                Retry
              </Button>
            )}
          </div>

          {/* Switch to Enterprise Camera */}
          {cameraError && !useEnterpriseCamera && (
            <Button
              onClick={() => setUseEnterpriseCamera(true)}
              className="w-full mt-3"
              variant="outline"
            >
              <Camera className="w-4 h-4 mr-2" />
              Switch to Enterprise Camera
            </Button>
          )}
        </div>

        {/* Security Notice */}
        <div className="px-4 pb-4 space-y-3">
          <div className="flex items-start gap-2 p-3 bg-primary/5 rounded-xl border border-primary/20">
            <Shield className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Anti-spoof Protection Active</span>
              <br />
              3-frame validation with liveness detection prevents photo and video attacks.
            </p>
          </div>

          {/* Camera Diagnostics Link - Prominent when errors occur */}
          <Button
            variant={cameraError || status === 'error' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => window.open('/camera-diagnostics', '_blank')}
            className={`w-full ${
              cameraError || status === 'error'
                ? 'bg-warning text-warning-foreground hover:bg-warning/90 animate-pulse'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <HelpCircle className="w-4 h-4 mr-2" />
            {cameraError || status === 'error' ? '⚠️ Camera Issue? Run Diagnostics Now' : 'Having camera issues? Run Diagnostics'}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default FaceRecognitionScanner;
