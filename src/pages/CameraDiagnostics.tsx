import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  ArrowLeft, 
  Camera, 
  Shield, 
  Wifi, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle,
  RefreshCw,
  Smartphone,
  Monitor,
  Video
} from "lucide-react";

interface DiagnosticCheck {
  name: string;
  status: "pending" | "success" | "error" | "warning";
  message: string;
  fix?: string;
}

const CameraDiagnostics = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  const [checks, setChecks] = useState<DiagnosticCheck[]>([
    { name: "HTTPS Connection", status: "pending", message: "Checking..." },
    { name: "Camera Permission", status: "pending", message: "Checking..." },
    { name: "Available Cameras", status: "pending", message: "Checking..." },
    { name: "Camera Stream", status: "pending", message: "Checking..." },
  ]);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string>("");
  const [isPreviewActive, setIsPreviewActive] = useState(false);
  const [platform, setPlatform] = useState<"android" | "ios" | "desktop">("desktop");

  useEffect(() => {
    // Detect platform
    const userAgent = navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(userAgent)) {
      setPlatform("ios");
    } else if (/android/.test(userAgent)) {
      setPlatform("android");
    } else {
      setPlatform("desktop");
    }

    runDiagnostics();

    return () => {
      stopPreview();
    };
  }, []);

  const updateCheck = (index: number, update: Partial<DiagnosticCheck>) => {
    setChecks(prev => prev.map((check, i) => 
      i === index ? { ...check, ...update } : check
    ));
  };

  const runDiagnostics = async () => {
    // Reset checks
    setChecks([
      { name: "HTTPS Connection", status: "pending", message: "Checking..." },
      { name: "Camera Permission", status: "pending", message: "Checking..." },
      { name: "Available Cameras", status: "pending", message: "Checking..." },
      { name: "Camera Stream", status: "pending", message: "Checking..." },
    ]);

    // Check 1: HTTPS
    const isSecure = window.location.protocol === "https:" || window.location.hostname === "localhost";
    updateCheck(0, {
      status: isSecure ? "success" : "error",
      message: isSecure ? "Secure connection active" : "Insecure connection - camera blocked",
      fix: isSecure ? undefined : "Camera requires HTTPS. Access via https:// URL."
    });

    // Check 2: Camera Permission
    try {
      const permissionStatus = await navigator.permissions.query({ name: "camera" as PermissionName });
      if (permissionStatus.state === "granted") {
        updateCheck(1, { status: "success", message: "Camera permission granted" });
      } else if (permissionStatus.state === "prompt") {
        updateCheck(1, { 
          status: "warning", 
          message: "Permission not yet requested",
          fix: "Click 'Start Preview' to request camera access"
        });
      } else {
        updateCheck(1, { 
          status: "error", 
          message: "Camera permission denied",
          fix: getPlatformPermissionFix()
        });
      }
    } catch {
      // Permissions API not supported, try direct access
      updateCheck(1, { status: "warning", message: "Cannot check - will test on preview" });
    }

    // Check 3: Available Cameras
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(d => d.kind === "videoinput");
      setCameras(videoDevices);
      
      if (videoDevices.length > 0) {
        setSelectedCamera(videoDevices[0].deviceId);
        updateCheck(2, { 
          status: "success", 
          message: `${videoDevices.length} camera(s) found` 
        });
      } else {
        updateCheck(2, { 
          status: "error", 
          message: "No cameras detected",
          fix: "Ensure camera is connected and not in use by another app"
        });
      }
    } catch (err) {
      updateCheck(2, { 
        status: "error", 
        message: "Cannot enumerate devices",
        fix: "Browser may not support camera access"
      });
    }

    // Check 4 will be updated when preview starts
    updateCheck(3, { 
      status: "warning", 
      message: "Click 'Start Preview' to test",
      fix: "Tests actual camera stream functionality"
    });
  };

  const getPlatformPermissionFix = (): string => {
    switch (platform) {
      case "ios":
        return "iOS: Settings → Safari → Camera → Allow. Or tap the 'AA' in address bar → Website Settings → Camera → Allow";
      case "android":
        return "Android: Settings → Apps → Browser → Permissions → Camera → Allow. Or tap the lock icon in address bar → Permissions → Camera";
      default:
        return "Desktop: Click the camera icon in address bar → Allow. Or go to browser Settings → Privacy → Site Settings → Camera";
    }
  };

  const startPreview = async () => {
    try {
      stopPreview();

      const constraints: MediaStreamConstraints = {
        video: selectedCamera 
          ? { deviceId: { exact: selectedCamera } }
          : { facingMode: "user" },
        audio: false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setIsPreviewActive(true);
        
        updateCheck(3, { status: "success", message: "Camera stream active" });
        updateCheck(1, { status: "success", message: "Camera permission granted" });

        // Re-enumerate to get labels
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(d => d.kind === "videoinput");
        setCameras(videoDevices);
        updateCheck(2, { status: "success", message: `${videoDevices.length} camera(s) available` });
      }
    } catch (err: any) {
      console.error("Camera error:", err);
      setIsPreviewActive(false);
      
      let errorMessage = "Failed to access camera";
      let fix = getPlatformPermissionFix();

      if (err.name === "NotAllowedError") {
        errorMessage = "Camera access denied by user";
      } else if (err.name === "NotFoundError") {
        errorMessage = "No camera found";
        fix = "Connect a camera or check if it's in use by another app";
      } else if (err.name === "NotReadableError") {
        errorMessage = "Camera is in use by another app";
        fix = "Close other apps using the camera and try again";
      } else if (err.name === "OverconstrainedError") {
        errorMessage = "Camera doesn't support requested settings";
        fix = "Try selecting a different camera";
      }

      updateCheck(3, { status: "error", message: errorMessage, fix });
      updateCheck(1, { 
        status: "error", 
        message: err.name === "NotAllowedError" ? "Permission denied" : "Check failed",
        fix 
      });
    }
  };

  const stopPreview = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsPreviewActive(false);
  };

  const switchCamera = async (deviceId: string) => {
    setSelectedCamera(deviceId);
    if (isPreviewActive) {
      stopPreview();
      setTimeout(() => startPreview(), 100);
    }
  };

  const getStatusIcon = (status: DiagnosticCheck["status"]) => {
    switch (status) {
      case "success": return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case "error": return <XCircle className="h-5 w-5 text-red-500" />;
      case "warning": return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      default: return <RefreshCw className="h-5 w-5 text-muted-foreground animate-spin" />;
    }
  };

  const getStatusBadge = (status: DiagnosticCheck["status"]) => {
    switch (status) {
      case "success": return <Badge className="bg-green-500/20 text-green-600 border-green-500/30">Pass</Badge>;
      case "error": return <Badge className="bg-red-500/20 text-red-600 border-red-500/30">Fail</Badge>;
      case "warning": return <Badge className="bg-yellow-500/20 text-yellow-600 border-yellow-500/30">Action Needed</Badge>;
      default: return <Badge className="bg-muted text-muted-foreground">Checking</Badge>;
    }
  };

  const getPlatformIcon = () => {
    switch (platform) {
      case "ios": return <Smartphone className="h-4 w-4" />;
      case "android": return <Smartphone className="h-4 w-4" />;
      default: return <Monitor className="h-4 w-4" />;
    }
  };

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Camera Diagnostics</h1>
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              {getPlatformIcon()}
              <span className="capitalize">{platform}</span>
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Diagnostic Checks */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Shield className="h-5 w-5 text-primary" />
                System Checks
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {checks.map((check, index) => (
                <motion.div
                  key={check.name}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="border rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(check.status)}
                      <span className="font-medium">{check.name}</span>
                    </div>
                    {getStatusBadge(check.status)}
                  </div>
                  <p className="text-sm text-muted-foreground">{check.message}</p>
                  {check.fix && (
                    <div className="bg-muted/50 rounded p-2 text-xs text-muted-foreground">
                      <strong>Fix:</strong> {check.fix}
                    </div>
                  )}
                </motion.div>
              ))}

              <Button onClick={runDiagnostics} variant="outline" className="w-full mt-4">
                <RefreshCw className="h-4 w-4 mr-2" />
                Re-run Checks
              </Button>
            </CardContent>
          </Card>

          {/* Camera Preview */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Video className="h-5 w-5 text-primary" />
                Live Preview
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Video Preview */}
              <div className="relative aspect-[4/3] bg-muted rounded-lg overflow-hidden">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                  style={{ transform: "scaleX(-1)" }}
                />
                {!isPreviewActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground">
                    <Camera className="h-12 w-12 mb-2 opacity-50" />
                    <span className="text-sm">Camera preview inactive</span>
                  </div>
                )}
              </div>

              {/* Camera Selection */}
              {cameras.length > 1 && (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Select Camera</label>
                  <select
                    value={selectedCamera}
                    onChange={(e) => switchCamera(e.target.value)}
                    className="w-full p-2 rounded-md border bg-background text-foreground"
                  >
                    {cameras.map((camera, index) => (
                      <option key={camera.deviceId} value={camera.deviceId}>
                        {camera.label || `Camera ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Controls */}
              <div className="flex gap-2">
                {!isPreviewActive ? (
                  <Button onClick={startPreview} className="flex-1">
                    <Camera className="h-4 w-4 mr-2" />
                    Start Preview
                  </Button>
                ) : (
                  <Button onClick={stopPreview} variant="destructive" className="flex-1">
                    Stop Preview
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Platform-Specific Tips */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Troubleshooting Tips for {platform.charAt(0).toUpperCase() + platform.slice(1)}</CardTitle>
          </CardHeader>
          <CardContent>
            {platform === "ios" && (
              <ul className="space-y-2 text-sm text-muted-foreground list-disc list-inside">
                <li>Safari is required for camera access on iOS</li>
                <li>Tap the "AA" button in address bar → Website Settings → Camera → Allow</li>
                <li>Go to Settings → Safari → Camera → set to "Allow"</li>
                <li>If using in-app browser, open in Safari instead</li>
                <li>Restart Safari if camera still doesn't work</li>
              </ul>
            )}
            {platform === "android" && (
              <ul className="space-y-2 text-sm text-muted-foreground list-disc list-inside">
                <li>Chrome/Firefox recommended for best camera support</li>
                <li>Tap the lock icon in address bar → Permissions → Camera → Allow</li>
                <li>Go to Settings → Apps → Browser → Permissions → Camera → Allow</li>
                <li>Close other apps that might be using the camera</li>
                <li>Clear browser cache if issues persist</li>
              </ul>
            )}
            {platform === "desktop" && (
              <ul className="space-y-2 text-sm text-muted-foreground list-disc list-inside">
                <li>Click the camera icon in the address bar to manage permissions</li>
                <li>Go to browser Settings → Privacy → Site Settings → Camera</li>
                <li>Ensure your camera is not being used by another application</li>
                <li>Try a different browser if issues persist (Chrome recommended)</li>
                <li>Check if your antivirus is blocking camera access</li>
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default CameraDiagnostics;
