import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Clock, UserCheck, CalendarCheck, Percent, TrendingUp, Activity, Users } from 'lucide-react';
import { dbListen } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

interface OverviewTabProps {
  pendingCount: number;
  approvedCount: number;
  sessionsCount: number;
  avgAttendance: number;
}

const OverviewTab: React.FC<OverviewTabProps> = ({ 
  pendingCount, 
  approvedCount, 
  sessionsCount, 
  avgAttendance 
}) => {
  const { user, userData } = useAuth();
  const [recentActivity, setRecentActivity] = useState<any[]>([]);

  useEffect(() => {
    // Listen for recent activity
    const unsubActivity = dbListen(`attendance_records`, (data) => {
      if (data) {
        const records = Object.entries(data).map(([id, record]: [string, any]) => ({
          id,
          ...record
        }));
        // Sort by timestamp and get recent
        const sorted = records.sort((a, b) => b.timestamp - a.timestamp).slice(0, 10);
        setRecentActivity(sorted);
      }
    });

    return () => unsubActivity();
  }, []);

  const stats = [
    { icon: Clock, label: 'Pending Requests', value: pendingCount, color: 'from-warning to-warning/80', trend: '+12%' },
    { icon: UserCheck, label: 'Active Students', value: approvedCount, color: 'from-success to-success/80', trend: '+8%' },
    { icon: CalendarCheck, label: 'Total Sessions', value: sessionsCount, color: 'from-primary to-primary/80', trend: '+15%' },
    { icon: Percent, label: 'Average Attendance', value: `${avgAttendance}%`, color: 'from-secondary to-secondary/80', trend: '+3%' },
  ];

  return (
    <div className="space-y-6">
      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
            className="glass rounded-2xl p-5 border border-border/50"
          >
            <div className="flex items-start justify-between mb-4">
              <div className={`w-12 h-12 bg-gradient-to-br ${stat.color} rounded-xl flex items-center justify-center shadow-lg`}>
                <stat.icon className="w-6 h-6 text-white" />
              </div>
              <div className="flex items-center gap-1 text-success text-sm font-medium">
                <TrendingUp className="w-4 h-4" />
                <span>{stat.trend}</span>
              </div>
            </div>
            <h3 className="text-3xl font-black text-foreground mb-1">{stat.value}</h3>
            <p className="text-muted-foreground text-sm">{stat.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Activity Feed */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
        className="glass rounded-2xl p-6 border border-border/50"
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Activity className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold text-foreground">Enterprise Activity Feed</h3>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-success/10 rounded-full">
            <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
            <span className="text-success text-sm font-medium">Real-time Updates</span>
          </div>
        </div>

        <div className="space-y-3">
          {recentActivity.length > 0 ? (
            recentActivity.map((activity, i) => (
              <div
                key={activity.id}
                className="flex items-center gap-4 p-4 bg-muted/30 rounded-xl hover:bg-muted/50 transition-colors"
              >
                <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                  <Users className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {activity.studentName || 'Student'} marked attendance
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {activity.sessionName || 'Session'} • {new Date(activity.timestamp).toLocaleTimeString()}
                  </p>
                </div>
                <span className="px-2 py-1 bg-success/10 text-success text-xs font-medium rounded-full">
                  Present
                </span>
              </div>
            ))
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <Activity className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>No recent activity</p>
              <p className="text-sm">Activity will appear here when students mark attendance</p>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default OverviewTab;
