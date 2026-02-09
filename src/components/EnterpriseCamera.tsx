import React, { useRef, useState, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, RefreshCw, AlertTriangle, CheckCircle, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

export interface EnterpriseCameraProps {
  onCapture: (imageData: string) => void;
  onClose?: () => void;
  autoStart?: boolean;
  showPreview?: boolean;
  facingMode?: 'user' | 'environment';
  aspectRatio?: number;
  quality?: number;
  minWidth?: number;
  minHeight?: number;
  hideControls?: boolean;
  className?: string;
}

export interface EnterpriseCameraRef {
  startCamera: () => Promise<boolean>;
  stopCamera: () => void;
  capturePhoto: () => string | null;
  switchCamera: () => Promise<void>;
  isActive: () => boolean;
  getVideoElement: () => HTMLVideoElement | null;
}

const EnterpriseCamera = forwardRef<EnterpriseCameraRef, EnterpriseCameraProps>(({ 
  onCapture,
  onClose,
  autoStart = true,
  showPreview = true,
  facingMode = 'user',
  aspectRatio = 4/3,
  quality = 0.85,
  minWidth = 480,
  minHeight = 360,
  hideControls = false,
  className = ''
}, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  const [cameraActive, setCameraActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [currentFacingMode, setCurrentFacingMode] = useState(facingMode);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  // Check for multiple cameras
  useEffect(() => {
    const checkCameras = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(device => device.kind === 'videoinput');
        setHasMultipleCameras(videoDevices.length > 1);
      } catch (err) {
        console.error('Error checking cameras:', err);
      }
    };
    checkCameras();
  }, []);

  // Start camera with robust error handling
  const startCamera = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError(null);
    setPermissionDenied(false);

    try {
      // Stop any existing stream
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }

      // Request camera with progressive fallback
      const constraints: MediaStreamConstraints[] = [
        // Ideal: High quality with specific facing mode
        {
          video: {
            facingMode: currentFacingMode,
            width: { ideal: 1280, min: minWidth },
            height: { ideal: 720, min: minHeight },
            frameRate: { ideal: 30, min: 15 }
          },
          audio: false
        },
        // Fallback 1: Lower resolution
        {
          video: {
            facingMode: currentFacingMode,
            width: { ideal: 640 },
            height: { ideal: 480 }
          },
          audio: false
        },
        // Fallback 2: Just video with facing mode
        {
          video: { facingMode: currentFacingMode },
          audio: false
        },
        // Fallback 3: Any video input
        {
          video: true,
          audio: false
        }
      ];

      let stream: MediaStream | null = null;
      let lastError: Error | null = null;

      for (const constraint of constraints) {
        try {
          console.log('Trying camera constraint:', JSON.stringify(constraint));
          stream = await navigator.mediaDevices.getUserMedia(constraint);
          console.log('Camera started successfully with constraint');
          break;
        } catch (err) {
          lastError = err as Error;
          console.warn('Constraint failed:', err);
          continue;
        }
      }

      if (!stream) {
        throw lastError || new Error('Unable to access camera');
      }

      if (videoRef.current) {
        const video = videoRef.current;
        video.srcObject = stream;
        streamRef.current = stream;

        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const cleanup = () => {
            video.removeEventListener('loadedmetadata', onLoaded);
            video.removeEventListener('loadeddata', onLoaded);
            video.removeEventListener('canplay', onLoaded);
            video.removeEventListener('playing', onLoaded);
            video.removeEventListener('error', onError);
          };

          const onLoaded = async () => {
            if (settled) return;
            settled = true;
            cleanup();
            try {
              await video.play();
            } catch {
              // ignore autoplay restrictions; preview may still work with user gesture
            }
            resolve();
          };

          const onError = () => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(new Error('Video failed to load'));
          };

          video.addEventListener('loadedmetadata', onLoaded, { once: true });
          video.addEventListener('loadeddata', onLoaded, { once: true });
          video.addEventListener('canplay', onLoaded, { once: true });
          video.addEventListener('playing', onLoaded, { once: true });
          video.addEventListener('error', onError, { once: true });

          setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve();
          }, 1500);
        });

        setCameraActive(true);
        setLoading(false);
        return true;
      }

      throw new Error('Video element not available');
    } catch (err: any) {
      console.error('Camera error:', err);
      
      let errorMessage = 'Unable to access camera';
      
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errorMessage = 'Camera permission denied. Please allow camera access in your browser settings.';
        setPermissionDenied(true);
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        errorMessage = 'No camera found. Please connect a camera and try again.';
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        errorMessage = 'Camera is in use by another application. Please close other apps using the camera.';
      } else if (err.name === 'OverconstrainedError') {
        errorMessage = 'Camera does not support the required settings.';
      } else if (err.name === 'SecurityError') {
        errorMessage = 'Camera access requires HTTPS. Please use a secure connection.';
      }
      
      setError(errorMessage);
      setCameraActive(false);
      setLoading(false);
      toast.error(errorMessage);
      return false;
    }
  }, [currentFacingMode, minWidth, minHeight]);

  // Stop camera
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        track.stop();
        console.log('Camera track stopped:', track.label);
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  // Capture photo
  const capturePhoto = useCallback((): string | null => {
    if (!videoRef.current || !canvasRef.current || !cameraActive) {
      toast.error('Camera not ready');
      return null;
    }

    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        toast.error('Canvas not available');
        return null;
      }

      // Set canvas size to match video
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      // Draw video frame to canvas (mirror if front camera)
      if (currentFacingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0);

      // Convert to data URL
      const imageData = canvas.toDataURL('image/jpeg', quality);
      
      setCapturedImage(imageData);
      onCapture(imageData);
      
      toast.success('Photo captured successfully!');
      return imageData;
    } catch (err) {
      console.error('Capture error:', err);
      toast.error('Failed to capture photo');
      return null;
    }
  }, [cameraActive, currentFacingMode, quality, onCapture]);

  // Switch camera
  const switchCamera = useCallback(async () => {
    const newFacingMode = currentFacingMode === 'user' ? 'environment' : 'user';
    setCurrentFacingMode(newFacingMode);
    stopCamera();
    // Wait a bit before restarting
    await new Promise(resolve => setTimeout(resolve, 300));
    await startCamera();
  }, [currentFacingMode, stopCamera, startCamera]);

  // Check if camera is active
  const isActive = useCallback(() => cameraActive, [cameraActive]);

  // Expose methods via ref
  useImperativeHandle(ref, () => ({
    startCamera,
    stopCamera,
    capturePhoto,
    switchCamera,
    isActive,
    getVideoElement: () => videoRef.current
  }));

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [autoStart, startCamera, stopCamera]);

  // Retry function
  const retryCamera = async () => {
    setCapturedImage(null);
    await startCamera();
  };

  // Retake photo
  const retakePhoto = () => {
    setCapturedImage(null);
  };

  return (
    <div className={`relative ${className}`}>
      {/* Camera View */}
      <div 
        className="relative bg-black rounded-2xl overflow-hidden"
        style={{ aspectRatio }}
      >
        {/* Loading State */}
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/80 z-10">
            <div className="text-center">
              <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-foreground">Starting camera...</p>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-destructive/10 z-10 p-4">
            <div className="text-center max-w-xs">
              <AlertTriangle className="w-12 h-12 text-destructive mx-auto mb-3" />
              <p className="text-sm text-destructive font-medium mb-3">{error}</p>
              <Button onClick={retryCamera} variant="outline" size="sm">
                <RefreshCw className="w-4 h-4 mr-2" />
                Try Again
              </Button>
              {permissionDenied && (
                <p className="text-xs text-muted-foreground mt-3">
                  Check your browser settings to enable camera access
                </p>
              )}
            </div>
          </div>
        )}

        {/* Video Element */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${
            currentFacingMode === 'user' ? 'scale-x-[-1]' : ''
          }`}
          style={{ display: capturedImage ? 'none' : 'block' }}
        />
        
        {/* Canvas for capture */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Captured Image Preview */}
        {showPreview && capturedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0"
          >
            <img 
              src={capturedImage} 
              alt="Captured" 
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-3">
              <Button onClick={retakePhoto} variant="outline" size="sm">
                <RefreshCw className="w-4 h-4 mr-2" />
                Retake
              </Button>
              <Button onClick={() => onCapture(capturedImage)} size="sm" className="bg-success">
                <CheckCircle className="w-4 h-4 mr-2" />
                Use Photo
              </Button>
            </div>
          </motion.div>
        )}

        {/* Camera Controls Overlay */}
        {cameraActive && !capturedImage && !hideControls && (
          <div className="absolute bottom-4 left-0 right-0 flex justify-center items-center gap-4">
            {/* Capture Button */}
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={capturePhoto}
              className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-lg border-4 border-primary"
            >
              <div className="w-12 h-12 bg-primary rounded-full" />
            </motion.button>

            {/* Switch Camera Button */}
            {hasMultipleCameras && (
              <Button
                onClick={switchCamera}
                variant="secondary"
                size="icon"
                className="w-10 h-10 rounded-full"
              >
                <RefreshCw className="w-5 h-5" />
              </Button>
            )}
          </div>
        )}

        {/* Close Button */}
        {onClose && (
          <Button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            variant="ghost"
            size="icon"
            className="absolute top-2 right-2 bg-black/50 hover:bg-black/70 text-white rounded-full"
          >
            <X className="w-5 h-5" />
          </Button>
        )}

        {/* Camera Active Indicator */}
        {cameraActive && !capturedImage && (
          <div className="absolute top-3 left-3 flex items-center gap-2 bg-black/50 rounded-full px-3 py-1">
            <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
            <span className="text-xs text-white font-medium">LIVE</span>
          </div>
        )}
      </div>

      {/* Start Camera Button (when not auto-started) */}
      {!cameraActive && !loading && !error && !autoStart && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Button onClick={startCamera} size="lg" className="bg-gradient-primary">
            <Camera className="w-5 h-5 mr-2" />
            Start Camera
          </Button>
        </div>
      )}
    </div>
  );
});

EnterpriseCamera.displayName = 'EnterpriseCamera';

export default EnterpriseCamera;
