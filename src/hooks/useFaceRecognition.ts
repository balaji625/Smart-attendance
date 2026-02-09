import { useState, useRef, useCallback, useEffect } from 'react';
import * as faceapi from 'face-api.js';
import { getAllFaceEmbeddings } from '@/lib/firebase';

// Configuration for high-accuracy face recognition
const FACE_DETECTION_OPTIONS = new faceapi.TinyFaceDetectorOptions({
  inputSize: 416, // Higher resolution for better accuracy
  scoreThreshold: 0.6 // Higher threshold for more reliable detections
});

// Matching threshold - lower = stricter matching (0.45 is industry standard for high security)
const MATCH_THRESHOLD = 0.45;

// Anti-spoof settings
const ANTI_SPOOF_FRAMES_REQUIRED = 3;
const ANTI_SPOOF_VARIANCE_THRESHOLD = 0.02;
const ANTI_SPOOF_BLINK_DETECTION = true;

interface FaceEmbedding {
  userId: string;
  embedding: number[];
  metadata?: {
    name?: string;
    rollNumber?: string;
  };
}

interface MatchResult {
  matched: boolean;
  userId: string | null;
  distance: number;
  confidence: number;
  metadata?: any;
  antiSpoofPassed: boolean;
  message: string;
}

interface AntiSpoofData {
  frames: Float32Array[];
  eyeAspectRatios: number[];
  headPositions: { x: number; y: number; z: number }[];
  timestamps: number[];
}

export const useFaceRecognition = () => {
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storedEmbeddings, setStoredEmbeddings] = useState<FaceEmbedding[]>([]);
  
  const antiSpoofDataRef = useRef<AntiSpoofData>({
    frames: [],
    eyeAspectRatios: [],
    headPositions: [],
    timestamps: []
  });

  // Load face-api models with all required nets for high accuracy
  const loadModels = useCallback(async () => {
    if (modelsLoaded) return true;
    
    setLoading(true);
    setError(null);
    
    try {
      const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/model';
      
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
        faceapi.nets.ageGenderNet.loadFromUri(MODEL_URL)
      ]);
      
      setModelsLoaded(true);
      return true;
    } catch (err) {
      console.error('Failed to load face-api models:', err);
      setError('Failed to load face recognition models');
      return false;
    } finally {
      setLoading(false);
    }
  }, [modelsLoaded]);

  // Fetch all stored face embeddings from database
  const loadStoredEmbeddings = useCallback(async () => {
    try {
      const embeddings = await getAllFaceEmbeddings();
      if (embeddings) {
        const formattedEmbeddings: FaceEmbedding[] = Object.entries(embeddings).map(
          ([userId, data]: [string, any]) => ({
            userId,
            embedding: data.embedding,
            metadata: data.metadata
          })
        );
        setStoredEmbeddings(formattedEmbeddings);
        return formattedEmbeddings;
      }
      return [];
    } catch (err) {
      console.error('Failed to load face embeddings:', err);
      return [];
    }
  }, []);

  // Calculate Euclidean distance between two face descriptors
  const calculateDistance = (descriptor1: number[] | Float32Array, descriptor2: number[] | Float32Array): number => {
    let sum = 0;
    for (let i = 0; i < descriptor1.length; i++) {
      const diff = descriptor1[i] - descriptor2[i];
      sum += diff * diff;
    }
    return Math.sqrt(sum);
  };

  // Calculate eye aspect ratio for blink detection
  const calculateEyeAspectRatio = (landmarks: faceapi.FaceLandmarks68): number => {
    const leftEye = landmarks.getLeftEye();
    const rightEye = landmarks.getRightEye();
    
    const calcEAR = (eye: faceapi.Point[]) => {
      const vertical1 = Math.sqrt(
        Math.pow(eye[1].x - eye[5].x, 2) + Math.pow(eye[1].y - eye[5].y, 2)
      );
      const vertical2 = Math.sqrt(
        Math.pow(eye[2].x - eye[4].x, 2) + Math.pow(eye[2].y - eye[4].y, 2)
      );
      const horizontal = Math.sqrt(
        Math.pow(eye[0].x - eye[3].x, 2) + Math.pow(eye[0].y - eye[3].y, 2)
      );
      return (vertical1 + vertical2) / (2.0 * horizontal);
    };
    
    return (calcEAR(leftEye) + calcEAR(rightEye)) / 2;
  };

  // Calculate head position from landmarks
  const calculateHeadPosition = (landmarks: faceapi.FaceLandmarks68) => {
    const nose = landmarks.getNose();
    const jaw = landmarks.getJawOutline();
    
    const noseTop = nose[0];
    const noseTip = nose[3];
    const leftJaw = jaw[0];
    const rightJaw = jaw[16];
    
    // Estimate pitch (up/down)
    const pitchAngle = Math.atan2(noseTip.y - noseTop.y, noseTip.x - noseTop.x);
    
    // Estimate yaw (left/right)
    const faceWidth = rightJaw.x - leftJaw.x;
    const noseOffset = noseTip.x - (leftJaw.x + faceWidth / 2);
    const yawRatio = noseOffset / (faceWidth / 2);
    
    // Estimate roll (tilt)
    const rollAngle = Math.atan2(rightJaw.y - leftJaw.y, rightJaw.x - leftJaw.x);
    
    return {
      x: pitchAngle,
      y: yawRatio,
      z: rollAngle
    };
  };

  // Analyze anti-spoof data
  const analyzeAntiSpoof = (): { passed: boolean; reason: string } => {
    const data = antiSpoofDataRef.current;
    
    if (data.frames.length < ANTI_SPOOF_FRAMES_REQUIRED) {
      return { passed: false, reason: 'Insufficient frames for liveness detection' };
    }

    // Check for descriptor variance across frames
    let totalVariance = 0;
    for (let i = 1; i < data.frames.length; i++) {
      const distance = calculateDistance(data.frames[i], data.frames[i - 1]);
      totalVariance += distance;
    }
    const avgVariance = totalVariance / (data.frames.length - 1);
    
    if (avgVariance < ANTI_SPOOF_VARIANCE_THRESHOLD * 0.1) {
      return { passed: false, reason: 'Static face detected - possible photo attack' };
    }
    
    if (avgVariance > ANTI_SPOOF_VARIANCE_THRESHOLD * 10) {
      return { passed: false, reason: 'Too much movement - unstable face detection' };
    }

    // Check for head movement variation
    const headMovement = data.headPositions.reduce((sum, pos, i) => {
      if (i === 0) return 0;
      const prev = data.headPositions[i - 1];
      return sum + Math.abs(pos.x - prev.x) + Math.abs(pos.y - prev.y) + Math.abs(pos.z - prev.z);
    }, 0);
    
    if (headMovement < 0.01) {
      return { passed: false, reason: 'No natural head movement detected' };
    }

    // Check eye aspect ratio variance (blink detection)
    if (ANTI_SPOOF_BLINK_DETECTION && data.eyeAspectRatios.length >= ANTI_SPOOF_FRAMES_REQUIRED) {
      const earVariance = data.eyeAspectRatios.reduce((sum, ear, i) => {
        if (i === 0) return 0;
        return sum + Math.abs(ear - data.eyeAspectRatios[i - 1]);
      }, 0) / data.eyeAspectRatios.length;
      
      // Natural faces show some EAR variance from micro-blinks
      if (earVariance < 0.001) {
        return { passed: false, reason: 'No natural eye movement detected' };
      }
    }

    return { passed: true, reason: 'Liveness verification passed' };
  };

  // Reset anti-spoof data
  const resetAntiSpoof = () => {
    antiSpoofDataRef.current = {
      frames: [],
      eyeAspectRatios: [],
      headPositions: [],
      timestamps: []
    };
  };

  // Collect anti-spoof frame
  const collectAntiSpoofFrame = (
    descriptor: Float32Array,
    landmarks: faceapi.FaceLandmarks68
  ) => {
    const data = antiSpoofDataRef.current;
    
    data.frames.push(descriptor);
    data.eyeAspectRatios.push(calculateEyeAspectRatio(landmarks));
    data.headPositions.push(calculateHeadPosition(landmarks));
    data.timestamps.push(Date.now());
    
    // Keep only recent frames
    const maxFrames = ANTI_SPOOF_FRAMES_REQUIRED + 2;
    if (data.frames.length > maxFrames) {
      data.frames.shift();
      data.eyeAspectRatios.shift();
      data.headPositions.shift();
      data.timestamps.shift();
    }
  };

  // Detect face and get descriptor from video/image/canvas input
  const detectFace = async (
    video: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
  ): Promise<{
    detected: boolean;
    descriptor: Float32Array | null;
    landmarks: faceapi.FaceLandmarks68 | null;
    expressions: faceapi.FaceExpressions | null;
    box: faceapi.Box | null;
  }> => {
    if (!modelsLoaded) {
      throw new Error('Models not loaded');
    }

    try {
      const detection = await faceapi
        .detectSingleFace(video, FACE_DETECTION_OPTIONS)
        .withFaceLandmarks()
        .withFaceDescriptor()
        .withFaceExpressions();

      if (!detection) {
        return { detected: false, descriptor: null, landmarks: null, expressions: null, box: null };
      }

      return {
        detected: true,
        descriptor: detection.descriptor,
        landmarks: detection.landmarks,
        expressions: detection.expressions,
        box: detection.detection.box
      };
    } catch (err) {
      console.error('Face detection error:', err);
      return { detected: false, descriptor: null, landmarks: null, expressions: null, box: null };
    }
  };

  // Find matching face from stored embeddings
  const findMatch = async (
    video: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    collectForAntiSpoof = true
  ): Promise<MatchResult> => {
    const detection = await detectFace(video);
    
    if (!detection.detected || !detection.descriptor) {
      return {
        matched: false,
        userId: null,
        distance: Infinity,
        confidence: 0,
        antiSpoofPassed: false,
        message: 'No face detected. Please position your face clearly in the frame.'
      };
    }

    // Collect anti-spoof data
    if (collectForAntiSpoof && detection.landmarks) {
      collectAntiSpoofFrame(detection.descriptor, detection.landmarks);
    }

    // Check if we have enough frames for anti-spoof verification
    const antiSpoofResult = analyzeAntiSpoof();
    
    if (!antiSpoofResult.passed) {
      return {
        matched: false,
        userId: null,
        distance: Infinity,
        confidence: 0,
        antiSpoofPassed: false,
        message: antiSpoofResult.reason
      };
    }

    // Find best match from stored embeddings
    let bestMatch: FaceEmbedding | null = null;
    let bestDistance = Infinity;

    for (const stored of storedEmbeddings) {
      const distance = calculateDistance(detection.descriptor, stored.embedding);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestMatch = stored;
      }
    }

    const matched = bestDistance < MATCH_THRESHOLD;
    const confidence = matched ? Math.max(0, (1 - bestDistance / MATCH_THRESHOLD) * 100) : 0;

    if (matched && bestMatch) {
      return {
        matched: true,
        userId: bestMatch.userId,
        distance: bestDistance,
        confidence: Math.round(confidence),
        metadata: bestMatch.metadata,
        antiSpoofPassed: true,
        message: `Face verified with ${Math.round(confidence)}% confidence`
      };
    }

    return {
      matched: false,
      userId: null,
      distance: bestDistance,
      confidence: 0,
      antiSpoofPassed: true,
      message: 'Face not recognized. Please ensure you are registered.'
    };
  };

  // Generate face descriptor for registration
  const generateDescriptor = async (
    video: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
  ): Promise<Float32Array | null> => {
    const detection = await detectFace(video);
    return detection.descriptor;
  };

  // Initialize hook - load models and embeddings
  useEffect(() => {
    loadModels();
    loadStoredEmbeddings();
  }, [loadModels, loadStoredEmbeddings]);

  return {
    modelsLoaded,
    loading,
    error,
    storedEmbeddings,
    loadModels,
    loadStoredEmbeddings,
    detectFace,
    findMatch,
    generateDescriptor,
    resetAntiSpoof,
    antiSpoofFrameCount: antiSpoofDataRef.current.frames.length,
    ANTI_SPOOF_FRAMES_REQUIRED,
    MATCH_THRESHOLD
  };
};

export type { MatchResult, FaceEmbedding };
