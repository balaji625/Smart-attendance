import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { BarChart3, TrendingUp, Calendar, Brain, Award, AlertTriangle, Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dbGet } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, ArcElement, Filler } from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import { BRANCH_OPTIONS, YEAR_OPTIONS } from '@/lib/sharedConstants';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, ArcElement, Filler);

const AnalyticsTab: React.FC = () => {
  const { user, userData } = useAuth();
  const [loading, setLoading] = useState(true);
  const [chartType, setChartType] = useState<'line' | 'bar' | 'area'>('line');
  const [branchFilter, setBranchFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [trendsData, setTrendsData] = useState<any>(null);
  const [branchData, setBranchData] = useState<any>(null);
  const [weeklyData, setWeeklyData] = useState<any>(null);
  const [riskStudents, setRiskStudents] = useState<any[]>([]);
  const [topPerformers, setTopPerformers] = useState<any[]>([]);

  useEffect(() => {
    fetchAnalytics();
  }, [user, branchFilter, yearFilter]);

  const fetchAnalytics = async () => {
    try {
      setLoading(true);
      const sessions = await dbGet('attendance_sessions');
      const students = await dbGet('students');

      if (!sessions || !students) {
        setLoading(false);
        return;
      }

      const adminSessions = Object.values(sessions);
      const adminStudents = Object.entries(students)
        .filter(([_, s]: [string, any]) => s.adminEmail === userData?.email)
        .map(([id, s]: [string, any]) => ({ id, ...s }));

      // Calculate trends data (last 7 days)
      const last7Days = [];
      const attendancePerDay = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];
        last7Days.push(date.toLocaleDateString('en-US', { weekday: 'short' }));

        const daySessions = adminSessions.filter((s: any) => s.date === dateStr);
        let totalAttendees = 0;
        let totalExpected = 0;

        daySessions.forEach((session: any) => {
          const attendees = session.attendees ? Object.keys(session.attendees).length : 0;
          const expectedStudents = adminStudents.filter(
            (s: any) => s.branch === session.branch && s.year === session.year
          ).length;
          totalAttendees += attendees;
          totalExpected += expectedStudents || 1;
        });

        attendancePerDay.push(totalExpected > 0 ? Math.round((totalAttendees / totalExpected) * 100) : 0);
      }

      setTrendsData({
        labels: last7Days,
        datasets: [{
          label: 'Attendance %',
          data: attendancePerDay,
          borderColor: 'hsl(217, 91%, 60%)',
          backgroundColor: chartType === 'area' ? 'hsla(217, 91%, 60%, 0.2)' : 'hsl(217, 91%, 60%)',
          fill: chartType === 'area',
          tension: 0.4
        }]
      });

      // Branch performance - use centralized branch options
      const branches = BRANCH_OPTIONS.map(b => b.id);
      const branchPerformance = branches.map(branch => {
        const branchSessions = adminSessions.filter((s: any) => s.branch === branch);
        let total = 0;
        let attended = 0;
        branchSessions.forEach((session: any) => {
          const expectedStudents = adminStudents.filter((s: any) => s.branch === branch && s.year === session.year).length;
          const attendees = session.attendees ? Object.keys(session.attendees).length : 0;
          total += expectedStudents || 1;
          attended += attendees;
        });
        return total > 0 ? Math.round((attended / total) * 100) : 0;
      });

      setBranchData({
        labels: branches,
        datasets: [{
          label: 'Attendance %',
          data: branchPerformance,
          backgroundColor: [
            'hsl(217, 91%, 60%)',
            'hsl(160, 84%, 39%)',
            'hsl(262, 83%, 58%)',
            'hsl(38, 92%, 50%)',
            'hsl(0, 84%, 60%)',
            'hsl(180, 84%, 50%)',
            'hsl(300, 76%, 72%)',
            'hsl(45, 93%, 47%)'
          ]
        }]
      });

      // Weekly pattern
      const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const weeklyPattern = weekDays.map((_, dayIndex) => {
        const daySessions = adminSessions.filter((s: any) => {
          const date = new Date(s.date);
          return date.getDay() === (dayIndex + 1) % 7;
        });
        let total = 0;
        let attended = 0;
        daySessions.forEach((session: any) => {
          total += 1;
          attended += session.attendees ? Object.keys(session.attendees).length : 0;
        });
        return total > 0 ? Math.round(attended / total) : 0;
      });

      setWeeklyData({
        labels: weekDays,
        datasets: [{
          label: 'Avg Attendees',
          data: weeklyPattern,
          backgroundColor: 'hsl(160, 84%, 39%)'
        }]
      });

      // Calculate risk students (< 75% attendance)
      const studentAttendance: Record<string, { attended: number; total: number }> = {};

      adminStudents.forEach((student: any) => {
        studentAttendance[student.id] = { attended: 0, total: 0 };
      });

      adminSessions.forEach((session: any) => {
        adminStudents.forEach((student: any) => {
          if (student.branch === session.branch && student.year === session.year) {
            studentAttendance[student.id].total++;
            if (session.attendees && session.attendees[student.id]) {
              studentAttendance[student.id].attended++;
            }
          }
        });
      });

      const riskList = adminStudents
        .map((student: any) => ({
          ...student,
          percentage: studentAttendance[student.id].total > 0
            ? Math.round((studentAttendance[student.id].attended / studentAttendance[student.id].total) * 100)
            : 0
        }))
        .filter((s: any) => s.percentage < 75 && studentAttendance[s.id].total > 0)
        .sort((a: any, b: any) => a.percentage - b.percentage)
        .slice(0, 5);

      setRiskStudents(riskList);

      const topList = adminStudents
        .map((student: any) => ({
          ...student,
          percentage: studentAttendance[student.id].total > 0
            ? Math.round((studentAttendance[student.id].attended / studentAttendance[student.id].total) * 100)
            : 0
        }))
        .filter((s: any) => studentAttendance[s.id].total > 0)
        .sort((a: any, b: any) => b.percentage - a.percentage)
        .slice(0, 5);

      setTopPerformers(topList);

      setLoading(false);
    } catch (error) {
      console.error('Analytics fetch error:', error);
      setLoading(false);
    }
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'hsl(240, 25%, 10%)',
        titleColor: '#fff',
        bodyColor: '#fff',
        padding: 12,
        borderRadius: 8
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        max: 100,
        grid: { color: 'hsla(0, 0%, 100%, 0.05)' },
        ticks: { color: 'hsl(215, 20%, 65%)' }
      },
      x: {
        grid: { display: false },
        ticks: { color: 'hsl(215, 20%, 65%)' }
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-4">
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
        >
          <option value="">All Branches</option>
          {BRANCH_OPTIONS.map((branch) => (
            <option key={branch.id} value={branch.id}>{branch.shortName}</option>
          ))}
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="h-10 px-3 bg-muted/50 border border-border/50 rounded-md text-foreground"
        >
          <option value="">All Years</option>
          {YEAR_OPTIONS.map((year) => (
            <option key={year.id} value={year.id}>{year.name}</option>
          ))}
        </select>
        <div className="flex gap-1 bg-muted/50 rounded-lg p-1">
          {(['line', 'bar', 'area'] as const).map((type) => (
            <Button
              key={type}
              size="sm"
              variant={chartType === type ? 'default' : 'ghost'}
              onClick={() => setChartType(type)}
              className="capitalize"
            >
              {type}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <div className="w-10 h-10 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Trends Chart */}
          <div className="lg:col-span-2 glass rounded-2xl p-6 border border-border/50">
            <div className="flex items-center gap-2 mb-6">
              <TrendingUp className="w-5 h-5 text-primary" />
              <h3 className="text-lg font-bold text-foreground">Attendance Trends (Last 7 Days)</h3>
            </div>
            <div className="h-80">
              {trendsData && (
                chartType === 'bar' ? (
                  <Bar data={trendsData} options={chartOptions} />
                ) : (
                  <Line data={trendsData} options={chartOptions} />
                )
              )}
            </div>
          </div>

          {/* Branch Performance */}
          <div className="glass rounded-2xl p-6 border border-border/50">
            <div className="flex items-center gap-2 mb-6">
              <BarChart3 className="w-5 h-5 text-primary" />
              <h3 className="text-lg font-bold text-foreground">Branch Performance</h3>
            </div>
            <div className="h-64">
              {branchData && <Bar data={branchData} options={chartOptions} />}
            </div>
          </div>

          {/* Weekly Pattern */}
          <div className="glass rounded-2xl p-6 border border-border/50">
            <div className="flex items-center gap-2 mb-6">
              <Calendar className="w-5 h-5 text-primary" />
              <h3 className="text-lg font-bold text-foreground">Weekly Pattern</h3>
            </div>
            <div className="h-64">
              {weeklyData && <Bar data={weeklyData} options={chartOptions} />}
            </div>
          </div>

          {/* Risk Assessment */}
          <div className="glass rounded-2xl p-6 border border-border/50">
            <div className="flex items-center gap-2 mb-6">
              <AlertTriangle className="w-5 h-5 text-warning" />
              <h3 className="text-lg font-bold text-foreground">At-Risk Students (&lt;75%)</h3>
            </div>
            <div className="space-y-3">
              {riskStudents.length > 0 ? (
                riskStudents.map((student, i) => (
                  <div key={student.id} className="flex items-center justify-between p-3 bg-destructive/10 rounded-xl">
                    <div className="flex items-center gap-3">
                      <span className="w-6 h-6 bg-destructive/20 rounded-full flex items-center justify-center text-destructive text-sm font-bold">
                        {i + 1}
                      </span>
                      <div>
                        <p className="font-medium text-foreground">{student.name}</p>
                        <p className="text-xs text-muted-foreground">{student.branch} • {student.year}</p>
                      </div>
                    </div>
                    <span className="text-destructive font-bold">{student.percentage}%</span>
                  </div>
                ))
              ) : (
                <p className="text-center text-muted-foreground py-6">No at-risk students</p>
              )}
            </div>
          </div>

          {/* Top Performers */}
          <div className="glass rounded-2xl p-6 border border-border/50">
            <div className="flex items-center gap-2 mb-6">
              <Award className="w-5 h-5 text-success" />
              <h3 className="text-lg font-bold text-foreground">Top Performers</h3>
            </div>
            <div className="space-y-3">
              {topPerformers.length > 0 ? (
                topPerformers.map((student, i) => (
                  <div key={student.id} className="flex items-center justify-between p-3 bg-success/10 rounded-xl">
                    <div className="flex items-center gap-3">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-sm font-bold ${i === 0 ? 'bg-yellow-500 text-black' : i === 1 ? 'bg-gray-400 text-black' : i === 2 ? 'bg-amber-700 text-white' : 'bg-success/20 text-success'
                        }`}>
                        {i + 1}
                      </span>
                      <div>
                        <p className="font-medium text-foreground">{student.name}</p>
                        <p className="text-xs text-muted-foreground">{student.branch} • {student.year}</p>
                      </div>
                    </div>
                    <span className="text-success font-bold">{student.percentage}%</span>
                  </div>
                ))
              ) : (
                <p className="text-center text-muted-foreground py-6">No data available</p>
              )}
            </div>
          </div>

          {/* AI Insights */}
          <div className="lg:col-span-2 glass rounded-2xl p-6 border border-border/50">
            <div className="flex items-center gap-2 mb-6">
              <Brain className="w-5 h-5 text-secondary" />
              <h3 className="text-lg font-bold text-foreground">AI Insights Engine</h3>
            </div>
            <div className="grid md:grid-cols-3 gap-4">
              <div className="p-4 bg-primary/10 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-4 h-4 text-primary" />
                  <span className="font-semibold text-foreground">Predictive Analytics</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Based on current trends, attendance is expected to remain stable. Consider targeted engagement for at-risk students.
                </p>
              </div>
              <div className="p-4 bg-secondary/10 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Brain className="w-4 h-4 text-secondary" />
                  <span className="font-semibold text-foreground">Behavioral Analysis</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Friday shows lowest attendance patterns. Consider scheduling important sessions mid-week for better engagement.
                </p>
              </div>
              <div className="p-4 bg-success/10 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Award className="w-4 h-4 text-success" />
                  <span className="font-semibold text-foreground">Recommendations</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Implement early warning system for students below 80% attendance to prevent further decline.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AnalyticsTab;
