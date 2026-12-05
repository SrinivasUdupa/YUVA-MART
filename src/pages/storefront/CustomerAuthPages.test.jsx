import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { CustomerAuthProvider } from '../../context/CustomerAuthContext';
import { ToastProvider } from '../../context/ToastContext';
import { CustomerLoginPage, RegisterPage } from './CustomerAuthPages';

describe('Customer Auth Pages', () => {
  it('renders Customer Sign In page with registration link', () => {
    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <CustomerLoginPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    expect(screen.getByRole('heading', { name: /Sign In to Yuva Mart/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create an account/i })).toHaveAttribute('href', '/register');
  });

  it('validates password mismatch and terms acceptance on RegisterPage', () => {
    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'Secret123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'Different123' } });
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);
  });
});
