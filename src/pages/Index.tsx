import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { GraduationCap, UserPlus, Shield, Brain, QrCode, BarChart3, Bell, ArrowRight, UserCheck } from 'lucide-react';
import AnimatedBackground from '@/components/AnimatedBackground';
import HeroShowcase from '@/components/HeroShowcase';
import { Button } from '@/components/ui/button';

const Index = () => {
  const navigate = useNavigate();

  const features = [
    { icon: Brain, title: 'TensorFlow AI Recognition', desc: 'Advanced TensorFlow.js neural networks with 99.9% accuracy, real-time face matching against registered photos.' },
    { icon: QrCode, title: 'Military-Grade QR Security', desc: 'Cryptographic QR codes with 5-second regeneration and advanced anti-fraud protection.' },
    { icon: BarChart3, title: 'Enterprise Analytics Engine', desc: 'Real-time analytics with predictive modeling and comprehensive reporting dashboard.' },
    { icon: Bell, title: 'Multi-Channel Notifications', desc: 'Enterprise notification system with email alerts and real-time parent communication.' },
  ];

  const stats = [
    { value: '100+', label: 'Students Monitored' },
    { value: '10', label: 'Enterprise Institutions' },
    { value: '1000+', label: 'Sessions Conducted' },
    { value: '99.9%', label: 'AI Accuracy Rate' },
  ];

  return (
    <div className="min-h-screen relative">
      <AnimatedBackground />
      
      {/* Header */}
      <header className="relative z-10 bg-card/95 backdrop-blur-xl border-b border-border/50 py-5">
        <div className="container mx-auto px-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-gradient-primary rounded-2xl flex items-center justify-center shadow-button border border-white/20">
              <UserCheck className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-black bg-gradient-to-r from-primary via-success to-secondary bg-clip-text text-transparent">
                Smart Attendance System
              </h1>
              <span className="text-muted-foreground text-sm font-semibold">Enterprise MNC AI-Powered Solution</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 py-12">
        <div className="container mx-auto px-6">
          {/* Hero Section */}
          <section className="grid lg:grid-cols-2 gap-12 items-center mb-20 min-h-[60vh]">
            <motion.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6 }}>
              <div className="inline-block px-6 py-3 bg-primary/15 backdrop-blur-lg rounded-full border border-primary/30 text-primary text-sm font-bold mb-6 shadow-glow">
                ✨ Revolutionary College Solution
              </div>
              <h2 className="text-4xl lg:text-5xl font-black mb-6 leading-tight">
                <span className="text-foreground">Next-Gen</span><br />
                <span className="bg-gradient-to-r from-primary via-success to-secondary bg-clip-text text-transparent">
                  Smart Student Attendance
                </span>
              </h2>
              <p className="text-lg text-muted-foreground mb-8 leading-relaxed">
                🎯 Effortless, accurate attendance with <strong className="text-foreground">AI-powered facial recognition</strong> & smart analytics.<br />
                ⏱️ Save time, 📊 stay organized, and make <strong className="text-foreground">data-driven decisions</strong> instantly! 🚀
              </p>
            </motion.div>
            
            <motion.div initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, delay: 0.2 }}>
              <HeroShowcase />
            </motion.div>
          </section>

          {/* Features */}
          <section className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-20">
            {features.map((feature, i) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 + 0.3 }}
                className="glass rounded-2xl p-6 hover:shadow-glow transition-all duration-300 group"
              >
                <div className="w-14 h-14 bg-gradient-primary rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                  <feature.icon className="w-7 h-7 text-white" />
                </div>
                <h3 className="text-lg font-bold text-foreground mb-2">{feature.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{feature.desc}</p>
              </motion.div>
            ))}
          </section>

          {/* Action Cards */}
          <section className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-20">
            {[
              { icon: GraduationCap, title: 'Student Portal', desc: 'Access your personalized analytics dashboard', path: '/student-auth', color: 'from-primary to-primary/80' },
              { icon: UserPlus, title: 'Registration', desc: 'Submit enrollment request with AI verification', path: '/register', color: 'from-success to-success/80' },
              { icon: Brain, title: 'Faculty Portal', desc: 'Manage sessions and track attendance', path: '/faculty-auth', color: 'from-secondary to-secondary/80' },
              { icon: Shield, title: 'Admin Hub', desc: 'Advanced administrative controls', path: '/admin-auth', color: 'from-warning to-warning/80' },
            ].map((card, i) => (
              <motion.button
                key={card.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 + 0.5 }}
                onClick={() => navigate(card.path)}
                className="glass rounded-2xl p-6 text-left hover:shadow-glow transition-all duration-300 group border border-border/50 hover:border-primary/50"
              >
                <div className={`w-16 h-16 bg-gradient-to-br ${card.color} rounded-xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform`}>
                  <card.icon className="w-8 h-8 text-white" />
                </div>
                <h3 className="text-xl font-bold text-foreground mb-2">{card.title}</h3>
                <p className="text-muted-foreground text-sm mb-4">{card.desc}</p>
                <div className="flex items-center gap-2 text-primary font-semibold text-sm group-hover:gap-3 transition-all">
                  <span>Access Now</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </motion.button>
            ))}
          </section>

          {/* Stats */}
          <section className="glass rounded-2xl p-8">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
              {stats.map((stat, i) => (
                <motion.div
                  key={stat.label}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.1 + 0.7 }}
                  className="text-center"
                >
                  <div className="text-3xl lg:text-4xl font-black bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent mb-2">
                    {stat.value}
                  </div>
                  <div className="text-muted-foreground text-sm font-semibold">{stat.label}</div>
                </motion.div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

export default Index;
