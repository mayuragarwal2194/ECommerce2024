import React, { useState, useEffect } from 'react';
import './Contact.css';
import { useUser } from '../../Context/UserContext';
import { submitContactForm } from '../../services/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Contact = () => {
  const { userInfo } = useUser();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState({ type: '', text: '' });

  // Prefill username and email for authenticated users without overwriting typed input
  useEffect(() => {
    if (!userInfo) return;
    setFormData((prev) => ({
      ...prev,
      username: prev.username || userInfo.username || userInfo.name || '',
      email: prev.email || userInfo.email || '',
    }));
  }, [userInfo]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  const validateForm = () => {
    const cleanUsername = formData.username.trim();
    const cleanEmail = formData.email.trim();
    const cleanMessage = formData.message.trim();

    if (cleanUsername.length < 3 || cleanUsername.length > 100) {
      return 'Username must be between 3 and 100 characters.';
    }
    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      return 'Please provide a valid email address (max 254 characters).';
    }
    if (cleanMessage.length < 1 || cleanMessage.length > 5000) {
      return 'Message must be between 1 and 5000 characters.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitStatus({ type: '', text: '' });

    const validationError = validateForm();
    if (validationError) {
      setSubmitStatus({ type: 'error', text: validationError });
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await submitContactForm({
        username: formData.username.trim(),
        email: formData.email.trim(),
        message: formData.message.trim(),
      });

      if (result.ok) {
        setSubmitStatus({
          type: 'success',
          text: result.message || 'Message sent successfully!',
        });
        setFormData({
          username: '',
          email: '',
          message: ''
        });
      } else {
        setSubmitStatus({
          type: 'error',
          text: result.message || 'Error sending message. Please try again.',
        });
      }
    } catch (error) {
      console.error('Error submitting form:', error);
      setSubmitStatus({
        type: 'error',
        text: 'An error occurred while sending the message. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className='section-padding'>
      <div className="container">
        <div className="section-header text-center">
          <h3 className="section-head">Contact Us</h3>
        </div>
        <div className="contact-form w-50 m-auto">
          {submitStatus.text && (
            <div
              className={`alert ${submitStatus.type === 'success' ? 'alert-success' : 'alert-danger'} text-center`}
              role={submitStatus.type === 'error' ? 'alert' : 'status'}
              aria-live="polite"
            >
              {submitStatus.text}
            </div>
          )}
          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label htmlFor="username" className="form-label cursor-pointer">Username</label>
              <input
                type="text"
                className="form-control"
                id="username"
                name="username"
                value={formData.username}
                onChange={handleChange}
                required
                minLength={3}
                maxLength={100}
                autoComplete="name"
                disabled={isSubmitting}
              />
            </div>

            <div className="mb-3">
              <label htmlFor="email" className="form-label cursor-pointer">Email</label>
              <input
                type="email"
                className="form-control"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                required
                maxLength={254}
                autoComplete="email"
                disabled={isSubmitting}
              />
            </div>

            <div className="mb-3">
              <label htmlFor="message" className="form-label cursor-pointer">Message</label>
              <textarea
                className="form-control"
                id="message"
                name="message"
                rows="4"
                value={formData.message}
                onChange={handleChange}
                required
                maxLength={5000}
                disabled={isSubmitting}
              ></textarea>
            </div>

            <div className="w-100 text-center mt-5">
              <button type="submit" className="ff-btn ff-btn-small ff-btn-fill-dark blog-btn text-capitalize text-decoration-none d-inline-block w-fit-content" disabled={isSubmitting}>
                {isSubmitting ? 'Sending...' : 'Submit'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Contact;
