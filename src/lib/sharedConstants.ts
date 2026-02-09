// =============================================================================
// ENTERPRISE SHARED CONSTANTS - Single Source of Truth
// =============================================================================
// This file centralizes all common constants used across Student, Faculty, and Admin
// DO NOT duplicate these values elsewhere - always import from here

// Branch Configuration - Centralized List
export const BRANCH_OPTIONS = [
  { id: 'CSE', name: 'Computer Science & Engineering', shortName: 'CSE' },
  { id: 'ECE', name: 'Electronics & Communication Engineering', shortName: 'ECE' },
  { id: 'ECS', name: 'Electronics & Computer Science', shortName: 'ECS' },
  { id: 'MECH', name: 'Mechanical Engineering', shortName: 'MECH' },
  { id: 'CIVIL', name: 'Civil Engineering', shortName: 'CIVIL' },
  { id: 'EEE', name: 'Electrical & Electronics Engineering', shortName: 'EEE' },
  { id: 'AI_ML', name: 'Artificial Intelligence & Machine Learning', shortName: 'AI/ML' },
  { id: 'DATA_SCIENCE', name: 'Data Science', shortName: 'DS' }
] as const;

// Year Configuration - Centralized List
export const YEAR_OPTIONS = [
  { id: '1st Year', name: '1st Year' },
  { id: '2nd Year', name: '2nd Year' },
  { id: '3rd Year', name: '3rd Year' },
  { id: '4th Year', name: '4th Year' }
] as const;

// Helper functions
export const getBranchName = (branchId: string): string => {
  const branch = BRANCH_OPTIONS.find(b => b.id === branchId);
  return branch?.name || branchId;
};

export const getBranchShortName = (branchId: string): string => {
  const branch = BRANCH_OPTIONS.find(b => b.id === branchId);
  return branch?.shortName || branchId;
};

export const getYearName = (yearId: string): string => {
  const year = YEAR_OPTIONS.find(y => y.id === yearId);
  return year?.name || yearId;
};

// Attendance threshold
export const ATTENDANCE_THRESHOLD = 75;

// Session durations (in minutes)
export const SESSION_DURATION_OPTIONS = [
  { value: 30, label: '30 minutes' },
  { value: 45, label: '45 minutes' },
  { value: 60, label: '1 hour' },
  { value: 90, label: '1.5 hours' },
  { value: 120, label: '2 hours' }
] as const;

// Verification methods
export const VERIFICATION_METHODS = {
  FACE_CODE: 'face+code',
  MANUAL: 'manual',
  CODE_ONLY: 'code' // Legacy, not recommended
} as const;
