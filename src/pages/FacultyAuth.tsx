import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BookOpen, Mail, Lock, Eye, EyeOff, ArrowLeft, UserCog, Building } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AnimatedBackground from '@/components/AnimatedBackground';
import { loginUser, dbGet } from '@/lib/firebase';
import { toast } from 'sonner';

const FacultyAuth = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Check if already logged in as faculty
  useEffect(() => {
    const checkAuth = async () => {
      const facultyId = sessionStorage.getItem('facultyId');
      if (facultyId) {
        const facultyData = await dbGet(`faculty/${facultyId}`);
        if (facultyData) {
          navigate('/faculty-dashboard');
        }
      }
    };
    checkAuth();
  }, [navigate]);

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    
    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    }
    
    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    try {
      // Check if faculty exists in database
      const facultyData = await dbGet('faculty');
      if (!facultyData) {
        throw new Error('No faculty accounts found. Please contact administrator.');
      }

      let facultyFound = false;
      let facultyId = '';
      let facultyInfo: any = null;

      // Find faculty by email
      Object.entries(facultyData).forEach(([id, faculty]: [string, any]) => {
        if (faculty.email?.toLowerCase() === formData.email.toLowerCase()) {
          facultyFound = true;
          facultyId = id;
          facultyInfo = faculty;
        }
      });

      if (!facultyFound) {
        throw new Error('Faculty account not found. Please contact administrator.');
      }

      // Verify password (for demo, check against stored password or use Firebase Auth)
      if (facultyInfo.password !== formData.password) {
        // Try Firebase Auth as fallback
        try {
          await loginUser(formData.email, formData.password);
        } catch {
          throw new Error('Invalid credentials. Please try again.');
        }
      }

      // Store faculty session
      sessionStorage.setItem('facultyId', facultyId);
      sessionStorage.setItem('facultyEmail', formData.email);
      sessionStorage.setItem('facultyName', facultyInfo.name || 'Faculty');
      sessionStorage.setItem('userRole', 'faculty');

      toast.success(`Welcome, ${facultyInfo.name || 'Faculty'}!`);
      navigate('/faculty-dashboard');
    } catch (error: any) {
      console.error('Faculty login error:', error);
      toast.error(error.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4">
      <AnimatedBackground />
      
      {/* Decorative Orbs */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-secondary/20 rounded-full blur-[100px] animate-pulse" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-primary/20 rounded-full blur-[100px] animate-pulse" />
      </div>

      {/* Back Button */}
      <motion.button
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        onClick={() => navigate('/')}
        className="absolute top-6 left-6 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors z-10"
      >
        <ArrowLeft className="w-5 h-5" />
        <span>Back to Home</span>
      </motion.button>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative z-10"
      >
        <div className="glass rounded-3xl p-8 shadow-card border border-border/50">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-gradient-to-br from-secondary to-primary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <BookOpen className="w-10 h-10 text-white" />
            </div>
            <h2 className="text-2xl font-bold text-foreground mb-2">Faculty Portal</h2>
            <p className="text-muted-foreground text-sm">Login to manage attendance sessions</p>
          </div>

          {/* Features Badge */}
          <div className="flex items-center justify-center gap-2 mb-6">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-secondary/10 rounded-full text-secondary text-xs font-medium">
              <UserCog className="w-3.5 h-3.5" />
              Session Management
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-full text-primary text-xs font-medium">
              <Building className="w-3.5 h-3.5" />
              Enterprise Grade
            </div>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input
                  type="email"
                  placeholder="Faculty Email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className={`h-14 pl-12 bg-muted/50 border-border/50 rounded-xl ${errors.email ? 'border-destructive' : ''}`}
                />
              </div>
              {errors.email && <p className="text-destructive text-sm mt-1">{errors.email}</p>}
            </div>

            <div>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className={`h-14 pl-12 pr-12 bg-muted/50 border-border/50 rounded-xl ${errors.password ? 'border-destructive' : ''}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errors.password && <p className="text-destructive text-sm mt-1">{errors.password}</p>}
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-14 bg-gradient-to-r from-secondary to-primary text-white font-semibold rounded-xl shadow-lg mt-6"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Signing in...
                </span>
              ) : (
                'Sign In'
              )}
            </Button>
          </form>

          {/* Help Text */}
          <p className="text-center text-muted-foreground text-sm mt-6">
            Need an account? Contact your institution administrator.
          </p>
        </div>
      </motion.div>
    </div>
  );
};

export default FacultyAuth;
