import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Contact from './Contact';
import * as api from '../../services/api';
import { useUser } from '../../Context/UserContext';

jest.mock('../../services/api', () => ({
  submitContactForm: jest.fn(),
}));

jest.mock('../../Context/UserContext', () => ({
  useUser: jest.fn(),
}));

describe('Contact Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUser.mockReturnValue({ userInfo: null });
  });

  test('prefills username and email for authenticated users', () => {
    useUser.mockReturnValue({
      userInfo: { username: 'Riya Sharma', email: 'riya@example.com' },
    });

    render(<Contact />);

    expect(screen.getByLabelText(/username/i)).toHaveValue('Riya Sharma');
    expect(screen.getByLabelText(/email/i)).toHaveValue('riya@example.com');
  });

  test('resets form and shows success status on successful submission', async () => {
    api.submitContactForm.mockResolvedValue({
      ok: true,
      status: 200,
      message: 'Message sent successfully',
    });

    render(<Contact />);

    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: 'Riya Sharma' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'riya@example.com' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Where is my order?' } });

    fireEvent.click(screen.getByRole('button', { name: /submit/i }));

    expect(await screen.findByRole('status')).toHaveTextContent('Message sent successfully');
    expect(api.submitContactForm).toHaveBeenCalledWith({
      username: 'Riya Sharma',
      email: 'riya@example.com',
      message: 'Where is my order?',
    });
    expect(screen.getByLabelText(/username/i)).toHaveValue('');
    expect(screen.getByLabelText(/email/i)).toHaveValue('');
    expect(screen.getByLabelText(/message/i)).toHaveValue('');
  });

  test('preserves form values and displays backend error message on failed submission', async () => {
    api.submitContactForm.mockResolvedValue({
      ok: false,
      status: 429,
      message: 'Too many contact form submissions from this IP, please try again later.',
    });

    render(<Contact />);

    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: 'Riya Sharma' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'riya@example.com' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Need help' } });

    fireEvent.click(screen.getByRole('button', { name: /submit/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many contact form submissions from this IP, please try again later.'
    );
    expect(screen.getByLabelText(/username/i)).toHaveValue('Riya Sharma');
    expect(screen.getByLabelText(/email/i)).toHaveValue('riya@example.com');
    expect(screen.getByLabelText(/message/i)).toHaveValue('Need help');
  });

  test('prevents duplicate submissions while request is in flight', async () => {
    let resolveRequest;
    api.submitContactForm.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        })
    );

    render(<Contact />);

    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: 'Riya Sharma' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'riya@example.com' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Hello' } });

    const submitButton = screen.getByRole('button', { name: /submit/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /sending/i })).toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /sending/i }));
    expect(api.submitContactForm).toHaveBeenCalledTimes(1);

    resolveRequest({ ok: true, status: 200, message: 'Message sent successfully' });
    expect(await screen.findByRole('status')).toHaveTextContent('Message sent successfully');
  });
});
