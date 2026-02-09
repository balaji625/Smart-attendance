import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { auth, dbGet, dbListen } from '@/lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';

// Extended to support Faculty role (isolated from student/admin)
export type UserType = 'student' | 'admin' | 'faculty' | null;

interface AuthContextType {
  user: User | null;
  userType: UserType;
  userData: any;
  loading: boolean;
  setUserType: (type: UserType) => void;
  setUserData: (data: any) => void;
  refreshUserData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userType, setUserType] = useState<UserType>(null);
  const [userData, setUserData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserData = async (firebaseUser: User) => {
    try {
      // Check if admin first
      const adminData = await dbGet(`admins/${firebaseUser.uid}`);
      if (adminData) {
        setUserType('admin');
        setUserData(adminData);
        return;
      }

      // Check if faculty (isolated role)
      const facultyData = await dbGet(`faculty/${firebaseUser.uid}`);
      if (facultyData) {
        setUserType('faculty');
        setUserData(facultyData);
        return;
      }

      // Check if student
      const studentData = await dbGet(`students/${firebaseUser.uid}`);
      if (studentData) {
        setUserType('student');
        setUserData(studentData);
        return;
      }

      // User exists in auth but not in database yet
      setUserType(null);
      setUserData(null);
    } catch (error) {
      console.error('Error fetching user data:', error);
      setUserType(null);
      setUserData(null);
    }
  };

  const refreshUserData = async () => {
    if (user) {
      await fetchUserData(user);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      
      if (firebaseUser) {
        await fetchUserData(firebaseUser);
      } else {
        setUserType(null);
        setUserData(null);
      }
      
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Real-time listener for user data updates
  useEffect(() => {
    if (!user) return;

    let unsubscribeAdmin: (() => void) | undefined;
    let unsubscribeStudent: (() => void) | undefined;

    // Listen for admin updates
    unsubscribeAdmin = dbListen(`admins/${user.uid}`, (data) => {
      if (data) {
        setUserType('admin');
        setUserData(data);
      }
    });

    // Listen for student updates
    unsubscribeStudent = dbListen(`students/${user.uid}`, (data) => {
      if (data) {
        setUserType('student');
        setUserData(data);
      }
    });

    return () => {
      if (unsubscribeAdmin) unsubscribeAdmin();
      if (unsubscribeStudent) unsubscribeStudent();
    };
  }, [user]);

  return (
    <AuthContext.Provider value={{ 
      user, 
      userType, 
      userData, 
      loading, 
      setUserType, 
      setUserData,
      refreshUserData 
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};