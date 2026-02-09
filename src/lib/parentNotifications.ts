import { sendAdminNotificationEmail } from './emailjs';
import { dbGet, dbSet } from './firebase';

interface StudentData {
  name: string;
  rollNumber: string;
  branch: string;
  year: string;
  parentEmail: string;
  email: string;
}

interface AttendanceStats {
  percentage: number;
  attended: number;
  total: number;
}

// Check if student needs low attendance alert
export const checkLowAttendanceAlert = async (
  studentId: string,
  studentData: StudentData,
  stats: AttendanceStats
): Promise<boolean> => {
  const threshold = 75;
  
  if (stats.percentage >= threshold) {
    return false;
  }

  // Check last alert sent
  const lastAlert = await dbGet(`alerts/${studentId}/lowAttendance`);
  const now = Date.now();
  const alertCooldown = 24 * 60 * 60 * 1000; // 24 hours

  if (lastAlert && (now - lastAlert.sentAt) < alertCooldown) {
    return false; // Already alerted within cooldown period
  }

  // Send alert
  const success = await sendLowAttendanceAlert(studentData, stats);
  
  if (success) {
    await dbSet(`alerts/${studentId}/lowAttendance`, {
      sentAt: now,
      percentage: stats.percentage,
      parentEmail: studentData.parentEmail
    });
  }

  return success;
};

// Send low attendance alert to parent
export const sendLowAttendanceAlert = async (
  student: StudentData,
  stats: AttendanceStats
): Promise<boolean> => {
  try {
    const sessionsNeeded = calculateSessionsNeeded(stats.attended, stats.total, 75);
    
    const result = await sendAdminNotificationEmail({
      to_email: student.parentEmail,
      to_name: `Parent of ${student.name}`,
      subject: `⚠️ Low Attendance Alert - ${student.name}`,
      student_name: student.name,
      roll_number: student.rollNumber,
      branch: student.branch,
      year: student.year,
      attendance_percentage: `${stats.percentage}%`,
      sessions_attended: stats.attended,
      total_sessions: stats.total,
      sessions_needed: sessionsNeeded,
      message_type: 'low_attendance_alert',
      message: `
Dear Parent/Guardian,

This is an automated alert to inform you that ${student.name}'s attendance has fallen below the required 75% threshold.

Current Attendance: ${stats.percentage}%
Sessions Attended: ${stats.attended} out of ${stats.total}
Sessions Needed to Reach 75%: ${sessionsNeeded}

Please encourage your ward to attend classes regularly to maintain academic eligibility.

Best regards,
Attendance Management System
      `.trim()
    });

    return result.success;
  } catch (error) {
    console.error('Failed to send low attendance alert:', error);
    return false;
  }
};

// Send weekly attendance summary
export const sendWeeklySummary = async (
  student: StudentData,
  stats: AttendanceStats,
  weeklyAttendance: { date: string; subject: string; present: boolean }[]
): Promise<boolean> => {
  try {
    const weeklyPresent = weeklyAttendance.filter(a => a.present).length;
    const weeklyTotal = weeklyAttendance.length;
    const weeklyPercentage = weeklyTotal > 0 ? Math.round((weeklyPresent / weeklyTotal) * 100) : 0;

    const attendanceList = weeklyAttendance.map(a => 
      `${a.date} - ${a.subject}: ${a.present ? '✓ Present' : '✗ Absent'}`
    ).join('\n');

    const result = await sendAdminNotificationEmail({
      to_email: student.parentEmail,
      to_name: `Parent of ${student.name}`,
      subject: `📊 Weekly Attendance Report - ${student.name}`,
      student_name: student.name,
      roll_number: student.rollNumber,
      branch: student.branch,
      year: student.year,
      attendance_percentage: `${stats.percentage}%`,
      weekly_percentage: `${weeklyPercentage}%`,
      weekly_present: weeklyPresent,
      weekly_total: weeklyTotal,
      sessions_attended: stats.attended,
      total_sessions: stats.total,
      message_type: 'weekly_summary',
      message: `
Dear Parent/Guardian,

Here is the weekly attendance summary for ${student.name}:

📅 This Week's Attendance
${attendanceList || 'No sessions this week'}

Weekly Stats: ${weeklyPresent}/${weeklyTotal} (${weeklyPercentage}%)
Overall Stats: ${stats.attended}/${stats.total} (${stats.percentage}%)

${stats.percentage < 75 ? '⚠️ ATTENTION: Overall attendance is below 75%. Please ensure regular attendance.' : '✓ Attendance is on track. Keep it up!'}

Best regards,
Attendance Management System
      `.trim()
    });

    return result.success;
  } catch (error) {
    console.error('Failed to send weekly summary:', error);
    return false;
  }
};

// Calculate sessions needed to reach target percentage
export const calculateSessionsNeeded = (
  attended: number,
  total: number,
  targetPercentage: number
): number => {
  // Formula: (attended + x) / (total + x) = targetPercentage / 100
  // Solving for x: x = (targetPercentage * total - 100 * attended) / (100 - targetPercentage)
  const numerator = (targetPercentage * total) - (100 * attended);
  const denominator = 100 - targetPercentage;
  
  if (denominator === 0) return 0;
  
  const sessions = Math.ceil(numerator / denominator);
  return sessions > 0 ? sessions : 0;
};

// Send attendance marked notification
export const sendAttendanceConfirmation = async (
  student: StudentData,
  sessionInfo: { subject: string; date: string; verificationMethod: string }
): Promise<boolean> => {
  try {
    const result = await sendAdminNotificationEmail({
      to_email: student.parentEmail,
      to_name: `Parent of ${student.name}`,
      subject: `✓ Attendance Marked - ${student.name}`,
      student_name: student.name,
      roll_number: student.rollNumber,
      subject_name: sessionInfo.subject,
      session_date: sessionInfo.date,
      verification_method: sessionInfo.verificationMethod,
      message_type: 'attendance_confirmation',
      message: `
Dear Parent/Guardian,

${student.name}'s attendance has been successfully marked.

Subject: ${sessionInfo.subject}
Date: ${sessionInfo.date}
Verification: ${sessionInfo.verificationMethod}
Time: ${new Date().toLocaleTimeString()}

Best regards,
Attendance Management System
      `.trim()
    });

    return result.success;
  } catch (error) {
    console.error('Failed to send attendance confirmation:', error);
    return false;
  }
};
