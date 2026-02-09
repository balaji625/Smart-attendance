import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard, Users, CalendarCheck, GraduationCap, BarChart3,
  FileText, Settings, LogOut, Bell, UserCheck, Menu, X, Clock,
  TrendingUp, Percent, ChevronRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { auth, dbListen, dbGet } from '@/lib/firebase';
import { toast } from 'sonner';
import OverviewTab from '@/components/admin/OverviewTab';
import RequestsTab from '@/components/admin/RequestsTab';
import SessionsTab from '@/components/admin/SessionsTab';
import StudentsTab from '@/components/admin/StudentsTab';
import AnalyticsTab from '@/components/admin/AnalyticsTab';
import ReportsTab from '@/components/admin/ReportsTab';
import SettingsTab from '@/components/admin/SettingsTab';
import FacultyTab from '@/components/admin/FacultyTab';

const tabs = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'requests', label: 'Requests', icon: Users, badge: true },
  { id: 'sessions', label: 'Sessions', icon: CalendarCheck },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'faculty', label: 'Faculty', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const AdminDashboard = () => {
  const navigate = useNavigate();
  const { user, userData, userType } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [sessionsCount, setSessionsCount] = useState(0);
  const [avgAttendance, setAvgAttendance] = useState(0);

  useEffect(() => {
    if (!user || userType !== 'admin') {
      navigate('/admin-auth');
      return;
    }

    // Listen for pending requests
    const unsubRequests = dbListen(`registration_requests`, (data) => {
      if (data) {
        const requests = Object.values(data) as any[];
        const pending = requests.filter((r: any) =>
          r.status === 'pending' && r.adminEmail === userData?.email
        );
        setPendingCount(pending.length);
      }
    });

    // Listen for approved students
    const unsubStudents = dbListen(`students`, (data) => {
      if (data) {
        const students = Object.values(data) as any[];
        const approved = students.filter((s: any) => s.adminEmail === userData?.email);
        setApprovedCount(approved.length);
      }
    });

    // Listen for sessions
    const unsubSessions = dbListen(`attendance_sessions`, (data) => {
      if (data) {
        const sessions = Object.values(data) as any[];
        const adminSessions = sessions;
        setSessionsCount(adminSessions.length);

        // Calculate average attendance
        let totalAttendance = 0;
        let sessionCount = 0;
        adminSessions.forEach((session: any) => {
          if (session.attendees) {
            const attendeeCount = Object.keys(session.attendees).length;
            totalAttendance += attendeeCount;
            sessionCount++;
          }
        });
        setAvgAttendance(sessionCount > 0 ? Math.round((totalAttendance / sessionCount) * 10) : 0);
      }
    });

    return () => {
      unsubRequests();
      unsubStudents();
      unsubSessions();
    };
  }, [user, userData, userType, navigate]);

  const handleLogout = async () => {
    try {
      await auth.signOut();
      toast.success('Logged out successfully');
      navigate('/');
    } catch (error) {
      toast.error('Failed to logout');
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'overview':
        return <OverviewTab pendingCount={pendingCount} approvedCount={approvedCount} sessionsCount={sessionsCount} avgAttendance={avgAttendance} />;
      case 'requests':
        return <RequestsTab />;
      case 'sessions':
        return <SessionsTab />;
      case 'students':
        return <StudentsTab />;
      case 'faculty':
        return <FacultyTab />;
      case 'analytics':
        return <AnalyticsTab />;
      case 'reports':
        return <ReportsTab />;
      case 'settings':
        return <SettingsTab />;
      default:
        return <OverviewTab pendingCount={pendingCount} approvedCount={approvedCount} sessionsCount={sessionsCount} avgAttendance={avgAttendance} />;
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card/95 backdrop-blur-xl border-b border-border/50 sticky top-0 z-50">
        <div className="container mx-auto px-4 lg:px-6">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-primary rounded-xl flex items-center justify-center shadow-lg">
                <UserCheck className="w-5 h-5 text-white" />
              </div>
              <div className="hidden sm:block">
                <h1 className="text-lg font-bold text-foreground">Smart Attendance</h1>
                <span className="text-xs text-muted-foreground">Enterprise Command Center</span>
              </div>
            </div>

            {/* Desktop Actions */}
            <div className="hidden lg:flex items-center gap-4">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-success/10 rounded-full">
                <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
                <span className="text-success text-sm font-medium">Live</span>
              </div>

              <div className="flex items-center gap-3 px-4 py-2 bg-muted/50 rounded-xl">
                <div className="w-9 h-9 bg-gradient-primary rounded-lg flex items-center justify-center">
                  <GraduationCap className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{userData?.collegeName || 'Admin'}</p>
                  <p className="text-xs text-muted-foreground">{userData?.email}</p>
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
      {mobileMenuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:hidden bg-card border-b border-border"
        >
          <div className="p-4 space-y-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${activeTab === tab.id
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted'
                  }`}
              >
                <tab.icon className="w-5 h-5" />
                <span className="font-medium">{tab.label}</span>
                {tab.badge && pendingCount > 0 && (
                  <span className="ml-auto bg-warning text-warning-foreground text-xs font-bold px-2 py-0.5 rounded-full">
                    {pendingCount}
                  </span>
                )}
              </button>
            ))}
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

      {/* Main Content */}
      <main className="container mx-auto px-4 lg:px-6 py-6">
        {/* Desktop Tabs */}
        <div className="hidden lg:flex items-center gap-2 mb-6 bg-card/50 p-2 rounded-2xl border border-border/50">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-all ${activeTab === tab.id
                  ? 'bg-primary text-primary-foreground shadow-lg'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
            >
              <tab.icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge && pendingCount > 0 && (
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-warning text-warning-foreground'
                  }`}>
                  {pendingCount}
                </span>
              )}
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
          {renderTabContent()}
        </motion.div>
      </main>
    </div>
  );
};

export default AdminDashboard;
