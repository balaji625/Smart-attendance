import emailjs from '@emailjs/browser';

// Enterprise EmailJS Configuration - Same as reference implementation
const emailjsConfig = {
  serviceId: 'service_tu66a5n',
  studentTemplateId: 'template_32szhod',
  adminTemplateId: 'template_mr6kxxk',
  publicKey: 'wBagepGngK0X9yHgy'
};

const emailjsAa = {
  serviceId: 'service_p1o40ec',
  approvalTemplateId: 'template_rglgqsa',
  adminNewStudentTemplateId: 'template_o4i9dqb',
  publicKey: '7zHQZpJQIUcsB9tr5'
};

// Initialize EmailJS with primary key
emailjs.init(emailjsConfig.publicKey);

export interface StudentData {
  name: string;
  roll: string;
  email: string;
  branch: string;
  year: string;
  parentEmail?: string;
  attendancePercentage?: number;
  totalSessions?: number;
  attendedSessions?: number;
}

export interface SessionData {
  id: string;
  subject: string;
  branch: string;
  year: string;
  duration: number;
  presentCount: number;
  totalStudents: number;
  adminEmail: string;
  createdAt: number;
  endedAt?: number;
}

// EMAIL TYPE 1: Session Request Email (When student registers)
export const sendSessionRequestEmail = async (
  studentData: StudentData,
  adminEmail: string
): Promise<{ success: boolean; error?: any }> => {
  try {
    console.log('📧 Sending session request email...');
    
    const templateParams = {
      to_email: adminEmail,
      student_name: studentData.name,
      student_email: studentData.email,
      student_roll: studentData.roll,
      student_branch: studentData.branch,
      student_year: studentData.year,
      parent_email: studentData.parentEmail || 'Not provided',
      request_date: new Date().toLocaleDateString(),
      request_time: new Date().toLocaleTimeString(),
      message: `New student registration request from ${studentData.name} (${studentData.roll}) - ${studentData.branch} ${studentData.year}`
    };

    const response = await emailjs.send(
      emailjsAa.serviceId,
      emailjsAa.adminNewStudentTemplateId,
      templateParams,
      emailjsAa.publicKey
    );

    console.log('✅ Session request email sent:', response);
    return { success: true };
  } catch (error) {
    console.error('❌ Session request email failed:', error);
    return { success: false, error };
  }
};

// EMAIL TYPE 2: Session Ended Summary Email (To Admin)
export const sendSessionEndedSummaryEmail = async (
  sessionData: SessionData,
  presentStudents: StudentData[],
  absentStudents: StudentData[]
): Promise<{ success: boolean; error?: any }> => {
  try {
    console.log('📧 Sending session ended summary email to admin...');
    
    const attendanceRate = sessionData.totalStudents > 0 
      ? Math.round((sessionData.presentCount / sessionData.totalStudents) * 100) 
      : 0;
    
    const templateParams = {
      to_email: sessionData.adminEmail,
      subject_name: sessionData.subject,
      session_branch: sessionData.branch,
      session_year: sessionData.year,
      session_duration: `${sessionData.duration} minutes`,
      session_date: new Date(sessionData.createdAt).toLocaleDateString(),
      session_start_time: new Date(sessionData.createdAt).toLocaleTimeString(),
      session_end_time: new Date(sessionData.endedAt || Date.now()).toLocaleTimeString(),
      present_count: sessionData.presentCount,
      absent_count: absentStudents.length,
      total_students: sessionData.totalStudents,
      attendance_rate: `${attendanceRate}%`,
      present_list: presentStudents.map(s => `${s.name} (${s.roll})`).join(', ') || 'None',
      absent_list: absentStudents.map(s => `${s.name} (${s.roll})`).join(', ') || 'None',
      message: `Session "${sessionData.subject}" has ended. Attendance: ${sessionData.presentCount}/${sessionData.totalStudents} (${attendanceRate}%)`
    };

    const response = await emailjs.send(
      emailjsConfig.serviceId,
      emailjsConfig.adminTemplateId,
      templateParams,
      emailjsConfig.publicKey
    );

    console.log('✅ Session summary email sent:', response);
    return { success: true };
  } catch (error) {
    console.error('❌ Session summary email failed:', error);
    return { success: false, error };
  }
};

// EMAIL TYPE 3: Absent Student Email (To Student & Parent)
export const sendAbsentStudentEmail = async (
  studentData: StudentData,
  sessionData: SessionData,
  newAttendancePercentage: number
): Promise<{ success: boolean; error?: any }> => {
  try {
    console.log('📧 Sending absent student email...');
    
    const templateParams = {
      to_email: studentData.email,
      parent_email: studentData.parentEmail || '',
      student_name: studentData.name,
      student_roll: studentData.roll,
      student_branch: studentData.branch,
      student_year: studentData.year,
      subject_name: sessionData.subject,
      session_date: new Date(sessionData.createdAt).toLocaleDateString(),
      attendance_percentage: `${newAttendancePercentage}%`,
      total_sessions: studentData.totalSessions || 0,
      attended_sessions: studentData.attendedSessions || 0,
      warning_level: newAttendancePercentage < 60 ? 'CRITICAL' : newAttendancePercentage < 75 ? 'WARNING' : 'INFO',
      threshold: 75,
      message: `You were marked absent for ${sessionData.subject} on ${new Date(sessionData.createdAt).toLocaleDateString()}. Your current attendance is ${newAttendancePercentage}%.`
    };

    const response = await emailjs.send(
      emailjsConfig.serviceId,
      emailjsConfig.studentTemplateId,
      templateParams,
      emailjsConfig.publicKey
    );

    console.log('✅ Absent student email sent:', response);
    return { success: true };
  } catch (error) {
    console.error('❌ Absent student email failed:', error);
    return { success: false, error };
  }
};

// EMAIL TYPE 4: Admin Accept/Reject Request Email
export const sendAdminResponseEmail = async (
  studentData: StudentData,
  approved: boolean,
  adminEmail: string,
  reason?: string
): Promise<{ success: boolean; error?: any }> => {
  try {
    console.log('📧 Sending admin response email...');
    
    const templateParams = {
      to_email: studentData.email,
      student_name: studentData.name,
      student_roll: studentData.roll,
      student_branch: studentData.branch,
      student_year: studentData.year,
      status: approved ? 'APPROVED' : 'REJECTED',
      admin_email: adminEmail,
      response_date: new Date().toLocaleDateString(),
      reason: reason || (approved ? 'Your registration has been approved. You can now login and mark attendance.' : 'Your registration was rejected. Please contact your administrator.'),
      message: approved 
        ? `Congratulations ${studentData.name}! Your registration has been approved. You can now login to mark attendance.`
        : `Dear ${studentData.name}, your registration request has been rejected. ${reason || 'Please contact your administrator for more details.'}`
    };

    const response = await emailjs.send(
      emailjsAa.serviceId,
      emailjsAa.approvalTemplateId,
      templateParams,
      emailjsAa.publicKey
    );

    console.log('✅ Admin response email sent:', response);
    return { success: true };
  } catch (error) {
    console.error('❌ Admin response email failed:', error);
    return { success: false, error };
  }
};

// Helper: Send low attendance warning to parent
export const sendLowAttendanceWarningEmail = async (
  studentData: StudentData,
  sessionsNeeded: number
): Promise<{ success: boolean; error?: any }> => {
  try {
    if (!studentData.parentEmail) {
      return { success: false, error: 'No parent email provided' };
    }

    const templateParams = {
      to_email: studentData.parentEmail,
      student_name: studentData.name,
      student_roll: studentData.roll,
      student_branch: studentData.branch,
      student_year: studentData.year,
      attendance_percentage: studentData.attendancePercentage || 0,
      total_sessions: studentData.totalSessions || 0,
      attended_sessions: studentData.attendedSessions || 0,
      sessions_needed: sessionsNeeded,
      threshold: 75,
      warning_date: new Date().toLocaleDateString(),
      message: `Your ward ${studentData.name} has attendance of ${studentData.attendancePercentage}% which is below the required 75%. They need to attend ${sessionsNeeded} more sessions to reach the minimum threshold.`
    };

    const response = await emailjs.send(
      emailjsConfig.serviceId,
      emailjsConfig.studentTemplateId,
      templateParams,
      emailjsConfig.publicKey
    );

    return { success: true };
  } catch (error) {
    console.error('Low attendance warning email failed:', error);
    return { success: false, error };
  }
};
