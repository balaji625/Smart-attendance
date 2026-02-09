import emailjs from '@emailjs/browser';

// EmailJS Configuration
const emailjsConfig = {
  serviceId: 'service_tu66a5n',
  studentTemplateId: 'template_32szhod',
  adminTemplateId: 'template_mr6kxxk',
  publicKey: 'wBagepGngK0X9yHgy'
};

// Initialize EmailJS
emailjs.init(emailjsConfig.publicKey);

export const sendStudentRegistrationEmail = async (params: Record<string, unknown>) => {
  try {
    const response = await emailjs.send(
      emailjsConfig.serviceId,
      emailjsConfig.studentTemplateId,
      params,
      emailjsConfig.publicKey
    );
    return { success: true, response };
  } catch (error) {
    console.error('Failed to send student email:', error);
    return { success: false, error };
  }
};

export const sendAdminNotificationEmail = async (params: Record<string, unknown>) => {
  try {
    const response = await emailjs.send(
      emailjsConfig.serviceId,
      emailjsConfig.adminTemplateId,
      params,
      emailjsConfig.publicKey
    );
    return { success: true, response };
  } catch (error) {
    console.error('Failed to send admin notification:', error);
    return { success: false, error };
  }
};
