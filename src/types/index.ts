export interface Student {
  uid: string;
  name: string;
  email: string;
  rollNumber: string;
  branch: string;
  year: string;
  parentEmail: string;
  adminEmail: string;
  photoURL?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  approvedAt?: number;
  faceEmbedding?: number[];
}

export interface Admin {
  uid: string;
  email: string;
  collegeName: string;
  createdAt: number;
}

export interface AttendanceSession {
  id: string;
  adminId: string;
  subject: string;
  branch: string;
  year: string;
  date: string;
  startTime: string;
  endTime: string;
  duration: number;
  status: 'active' | 'ended';
  currentQRNumber?: number;
  lastQRUpdate?: number;
  qrSecurityHash?: string;
  createdAt: number;
  endedAt?: number;
  attendees?: Record<string, AttendanceRecord>;
}

export interface AttendanceRecord {
  studentId: string;
  studentName: string;
  rollNumber: string;
  markedAt: number;
  verificationMethod: 'qr' | 'face' | 'code';
  faceMatchScore?: number;
}

export interface FaceEmbedding {
  embedding: number[];
  metadata?: {
    studentId?: string;
    studentName?: string;
    rollNumber?: string;
  };
  updatedAt: number;
}

export interface RegistrationRequest {
  id: string;
  name: string;
  email: string;
  rollNumber: string;
  branch: string;
  year: string;
  parentEmail: string;
  adminEmail: string;
  photoURL?: string;
  photoData?: string;
  faceDescriptor?: number[];
  qualityScore?: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  processedAt?: number;
  processedBy?: string;
}

export interface AttendanceStats {
  totalSessions: number;
  attendedSessions: number;
  percentage: number;
  streak: number;
  lastAttended?: string;
}

export interface ChartData {
  labels: string[];
  datasets: {
    label: string;
    data: number[];
    backgroundColor?: string | string[];
    borderColor?: string;
    fill?: boolean;
  }[];
}

export type UserType = 'student' | 'admin' | null;

export interface AuthState {
  user: any | null;
  userType: UserType;
  userData: Student | Admin | null;
  loading: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  duration?: number;
}
