import React from 'react';
import { motion } from 'framer-motion';

interface HeroShowcaseProps {
  className?: string;
}

const HeroShowcase: React.FC<HeroShowcaseProps> = ({ className }) => {
  return (
    <div className={`relative h-[380px] w-full ${className}`}>
      <div className="relative w-full h-full flex items-center justify-center">
        {/* Attendance Card */}
        <motion.div 
          className="absolute glass rounded-2xl p-6 w-60 z-30"
          style={{ transform: 'rotate(-3deg)' }}
          animate={{
            y: [0, -10, -15, 8, 0],
            x: [0, -15, 10, -10, 0],
            rotate: [-3, -5, -1, -4, -3]
          }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
        >
          <div className="flex items-center gap-3 mb-4 text-primary font-bold text-sm">
            <i className="fas fa-calendar-check text-lg"></i>
            <span>Live Session</span>
          </div>
          <div className="flex gap-8">
            <div className="text-center">
              <div className="text-3xl font-black text-foreground">96%</div>
              <div className="text-muted-foreground text-sm font-semibold">Present</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-black text-foreground">247</div>
              <div className="text-muted-foreground text-sm font-semibold">Students</div>
            </div>
          </div>
        </motion.div>

        {/* Face Recognition Demo */}
        <motion.div 
          className="absolute glass rounded-2xl p-5 w-52 z-20 right-4 top-8"
          animate={{
            y: [12, -8, -12, 15, 12],
            x: [25, 40, 15, 28, 25],
            rotate: [2, 4, 0, 3, 2]
          }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 3 }}
        >
          <div className="w-28 h-28 border-2 border-primary rounded-full relative mx-auto mb-3 overflow-hidden">
            <div className="absolute inset-2 border-2 border-dashed border-success rounded-full animate-pulse"></div>
            <div className="scan-line"></div>
          </div>
          <div className="flex items-center gap-2 text-success font-bold text-sm justify-center">
            <i className="fas fa-check-circle"></i>
            <span>TensorFlow AI Active</span>
          </div>
        </motion.div>

        {/* Analytics Preview */}
        <motion.div 
          className="absolute glass rounded-2xl p-5 w-56 z-10 bottom-4 left-8"
          animate={{
            y: [25, 12, 4, 28, 25],
            x: [-15, -30, -8, -22, -15],
            rotate: [-1, -3, 1, -2, -1]
          }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 6 }}
        >
          <div className="flex items-center gap-3 mb-4 text-primary font-bold text-sm">
            <i className="fas fa-chart-line text-lg"></i>
            <span>Enterprise Analytics</span>
          </div>
          <div className="flex gap-2 items-end h-20">
            {[85, 94, 91, 98, 87].map((height, i) => (
              <motion.div 
                key={i}
                className="flex-1 bg-gradient-to-t from-primary to-secondary rounded"
                initial={{ height: 0 }}
                animate={{ height: `${height}%` }}
                transition={{ delay: i * 0.1 + 0.5, duration: 0.5 }}
              />
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default HeroShowcase;
