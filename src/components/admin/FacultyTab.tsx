import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { 
  Users, Search, BookOpen, Calendar, Clock, Eye, 
  GraduationCap, Mail, Phone, Building, Hash,
  ChevronRight, Filter, X, Plus, Lock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dbListen, dbGet, dbSet, registerUser } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { BRANCH_OPTIONS, YEAR_OPTIONS } from '@/lib/sharedConstants';

interface Faculty {
  id: string;
  name: string;
  email: string;
  facultyId: string;
  department?: string;
  phone?: string;
  createdAt: number;
}

interface FacultySession {
  id: string;
  subject: string;
  branch: string;
  year: string;
  date: string;
  startTime: string;
  endTime: string;
  status: 'active' | 'ended';
  presentCount?: number;
  totalStudents?: number;
  createdAt: number;
}

const FacultyTab: React.FC = () => {
  const { user, userData } = useAuth();
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFaculty, setSelectedFaculty] = useState<Faculty | null>(null);
  const [facultySessions, setFacultySessions] = useState<FacultySession[]>([]);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [createForm, setCreateForm] = useState({
    name: '',
    facultyId: '',
    email: '',
    password: '',
    department: '',
    phone: ''
  });

  // Dynamic subjects from sessions
  const [dynamicSubjects, setDynamicSubjects] = useState<string[]>([]);
  const [filterSubject, setFilterSubject] = useState<string>('');

  useEffect(() => {
    // Listen for faculty data
    const unsubFaculty = dbListen('faculty', (data) => {
      if (data) {
        const facultyList = Object.entries(data).map(([id, f]: [string, any]) => ({
          id,
          ...f
        }));
        setFaculty(facultyList);
      } else {
        setFaculty([]);
      }
      setLoading(false);
    });

    // Listen for sessions to get dynamic subjects
    const unsubSessions = dbListen('attendance_sessions', (data) => {
      if (data) {
        const subjects = new Set<string>();
        Object.values(data).forEach((session: any) => {
          if (session.subject) {
            subjects.add(session.subject.toUpperCase());
          }
        });
        setDynamicSubjects(Array.from(subjects).sort());
      }
    });

    return () => {
      unsubFaculty();
      unsubSessions();
    };
  }, []);

  // Filter faculty based on search
  const filteredFaculty = useMemo(() => {
    let result = faculty;
    
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(f => 
        f.name?.toLowerCase().includes(query) ||
        f.email?.toLowerCase().includes(query) ||
        f.facultyId?.toLowerCase().includes(query)
      );
    }
    
    return result;
  }, [faculty, searchQuery]);

  // Load faculty sessions
  const loadFacultySessions = async (facultyData: Faculty) => {
    setLoadingSessions(true);
    try {
      const sessionsData = await dbGet('attendance_sessions');
      if (sessionsData) {
        const sessions: FacultySession[] = [];
        Object.entries(sessionsData).forEach(([id, session]: [string, any]) => {
          if (session.adminId === facultyData.id || session.facultyId === facultyData.id) {
            sessions.push({
              id,
              subject: session.subject,
              branch: session.branch,
              year: session.year,
              date: session.date,
              startTime: session.startTime,
              endTime: session.endTime,
              status: session.status,
              presentCount: session.presentCount || 0,
              totalStudents: session.totalStudents || 0,
              createdAt: session.createdAt
            });
          }
        });
        // Sort by date descending
        sessions.sort((a, b) => b.createdAt - a.createdAt);
        setFacultySessions(sessions);
      } else {
        setFacultySessions([]);
      }
    } catch (error) {
      console.error('Error loading faculty sessions:', error);
      toast.error('Failed to load faculty sessions');
    } finally {
      setLoadingSessions(false);
    }
  };

  const viewFacultyDetails = async (facultyData: Faculty) => {
    setSelectedFaculty(facultyData);
    await loadFacultySessions(facultyData);
    setShowDetailsModal(true);
  };

  const validateCreate = () => {
    const e: Record<string, string> = {};
    if (!createForm.name.trim()) e.name = 'Name is required';
    if (!createForm.facultyId.trim()) e.facultyId = 'Faculty ID is required';
    if (!createForm.email.trim()) e.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.email)) e.email = 'Invalid email format';
    if (!createForm.password) e.password = 'Password is required';
    else if (createForm.password.length < 6) e.password = 'Password must be at least 6 characters';
    setCreateErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleCreateFaculty = async () => {
    if (!validateCreate()) return;
    setCreating(true);
    try {
      const allFaculty = await dbGet('faculty');
      if (allFaculty) {
        const dup = Object.values(allFaculty).some((f: any) =>
          (f.email || '').toLowerCase() === createForm.email.toLowerCase() ||
          (f.facultyId || '').toLowerCase() === createForm.facultyId.toLowerCase()
        );
        if (dup) {
          toast.error('Faculty with this Email or Faculty ID already exists');
          return;
        }
      }

      const cred = await registerUser(createForm.email, createForm.password);
      const uid = cred.user.uid;

      await dbSet(`faculty/${uid}`, {
        name: createForm.name.trim(),
        email: createForm.email.trim().toLowerCase(),
        facultyId: createForm.facultyId.trim(),
        department: createForm.department.trim() || '',
        phone: createForm.phone.trim() || '',
        createdAt: Date.now(),
        authUid: uid
      });

      setShowCreateModal(false);
      setCreateForm({ name: '', facultyId: '', email: '', password: '', department: '', phone: '' });
      setCreateErrors({});
      toast.success('Faculty account created');
    } catch (error: any) {
      console.error('Create faculty error:', error);
      toast.error(error?.message || 'Failed to create faculty');
    } finally {
      setCreating(false);
    }
  };

  // Get unique subjects handled by selected faculty
  const facultySubjects = useMemo(() => {
    const subjects = new Set<string>();
    facultySessions.forEach(s => {
      if (s.subject) subjects.add(s.subject);
    });
    return Array.from(subjects);
  }, [facultySessions]);

  // Filter sessions by subject
  const filteredSessions = useMemo(() => {
    if (!filterSubject) return facultySessions;
    return facultySessions.filter(s => s.subject === filterSubject);
  }, [facultySessions, filterSubject]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass rounded-2xl p-6 border border-border/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
              <Users className="w-6 h-6 text-primary" />
              Faculty Management
            </h2>
            <p className="text-muted-foreground text-sm mt-1">
              Create faculty accounts and view session history
            </p>
          </div>
          <Button onClick={() => setShowCreateModal(true)} className="bg-gradient-primary">
            <Plus className="w-4 h-4 mr-2" />
            Add Faculty
          </Button>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search by Faculty ID, name, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-muted/50 border-border/50 h-12"
          />
        </div>
      </div>

      {/* Faculty List */}
      <div className="glass rounded-2xl p-6 border border-border/50">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
          </div>
        ) : filteredFaculty.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Users className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">No faculty found</p>
            <p className="text-sm">
              {searchQuery ? 'Try a different search term' : 'No faculty registered yet'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFaculty.map((f) => (
              <motion.div
                key={f.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center justify-between p-4 rounded-xl bg-muted/30 hover:bg-muted/50 transition-all border border-border/30"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-gradient-primary rounded-xl flex items-center justify-center">
                    <GraduationCap className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <p className="font-semibold text-foreground">{f.name}</p>
                    <p className="text-sm text-muted-foreground">{f.email}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        ID: {f.facultyId}
                      </span>
                      {f.department && (
                        <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                          {f.department}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => viewFacultyDetails(f)}
                >
                  <Eye className="w-4 h-4 mr-2" />
                  View Details
                </Button>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {showCreateModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="bg-card rounded-2xl p-6 max-w-lg w-full border border-border/50"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-foreground">Add Faculty</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Name</label>
                <Input
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className={`bg-muted/50 border-border/50 ${createErrors.name ? 'border-destructive' : ''}`}
                />
                {createErrors.name && <p className="text-destructive text-xs mt-1">{createErrors.name}</p>}
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Faculty ID</label>
                <Input
                  value={createForm.facultyId}
                  onChange={(e) => setCreateForm({ ...createForm, facultyId: e.target.value })}
                  className={`bg-muted/50 border-border/50 ${createErrors.facultyId ? 'border-destructive' : ''}`}
                />
                {createErrors.facultyId && <p className="text-destructive text-xs mt-1">{createErrors.facultyId}</p>}
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Email</label>
                <Input
                  type="email"
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  className={`bg-muted/50 border-border/50 ${createErrors.email ? 'border-destructive' : ''}`}
                />
                {createErrors.email && <p className="text-destructive text-xs mt-1">{createErrors.email}</p>}
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    type="password"
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    className={`pl-9 bg-muted/50 border-border/50 ${createErrors.password ? 'border-destructive' : ''}`}
                  />
                </div>
                {createErrors.password && <p className="text-destructive text-xs mt-1">{createErrors.password}</p>}
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Department</label>
                <Input
                  value={createForm.department}
                  onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                  className="bg-muted/50 border-border/50"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Phone</label>
                <Input
                  value={createForm.phone}
                  onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                  className="bg-muted/50 border-border/50"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <Button variant="outline" className="flex-1" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button className="flex-1 bg-gradient-primary" onClick={handleCreateFaculty} disabled={creating}>
                {creating ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Faculty Details Modal */}
      {showDetailsModal && selectedFaculty && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setShowDetailsModal(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="bg-card rounded-2xl p-6 max-w-3xl w-full max-h-[85vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 bg-gradient-primary rounded-2xl flex items-center justify-center">
                  <GraduationCap className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-foreground">{selectedFaculty.name}</h3>
                  <p className="text-muted-foreground">{selectedFaculty.email}</p>
                </div>
              </div>
              <button 
                onClick={() => setShowDetailsModal(false)} 
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Faculty Info */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 p-4 bg-muted/30 rounded-xl">
              <div className="flex items-center gap-2">
                <Hash className="w-4 h-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Faculty ID</p>
                  <p className="text-sm font-medium text-foreground">{selectedFaculty.facultyId}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Department</p>
                  <p className="text-sm font-medium text-foreground">{selectedFaculty.department || 'N/A'}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Total Sessions</p>
                  <p className="text-sm font-medium text-foreground">{facultySessions.length}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Subjects</p>
                  <p className="text-sm font-medium text-foreground">{facultySubjects.length}</p>
                </div>
              </div>
            </div>

            {/* Subjects Handled */}
            {facultySubjects.length > 0 && (
              <div className="mb-4">
                <p className="text-sm font-medium text-foreground mb-2">Subjects Handled:</p>
                <div className="flex flex-wrap gap-2">
                  {facultySubjects.map((subject) => (
                    <span 
                      key={subject}
                      className="text-xs bg-primary/10 text-primary px-3 py-1 rounded-full"
                    >
                      {subject}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Session Filter */}
            <div className="flex items-center gap-3 mb-4">
              <Filter className="w-4 h-4 text-muted-foreground" />
              <select
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                className="h-9 px-3 text-sm bg-muted/50 border border-border/50 rounded-md text-foreground"
              >
                <option value="">All Subjects</option>
                {facultySubjects.map(subject => (
                  <option key={subject} value={subject}>{subject}</option>
                ))}
              </select>
              {filterSubject && (
                <Button variant="ghost" size="sm" onClick={() => setFilterSubject('')}>
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>

            {/* Sessions List */}
            <div className="flex-1 overflow-y-auto">
              <h4 className="text-sm font-medium text-muted-foreground mb-3">Session History</h4>
              {loadingSessions ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No sessions found</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredSessions.map((session) => (
                    <div
                      key={session.id}
                      className={`flex items-center justify-between p-3 rounded-xl ${
                        session.status === 'active' 
                          ? 'bg-success/10 border border-success/30' 
                          : 'bg-muted/30'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          session.status === 'active' ? 'bg-success' : 'bg-muted'
                        }`}>
                          <BookOpen className={`w-5 h-5 ${
                            session.status === 'active' ? 'text-white' : 'text-muted-foreground'
                          }`} />
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{session.subject}</p>
                          <p className="text-xs text-muted-foreground">
                            {session.branch} • {session.year} • {session.date}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-foreground">
                          {session.presentCount}/{session.totalStudents}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {session.startTime} - {session.endTime}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
};

export default FacultyTab;
