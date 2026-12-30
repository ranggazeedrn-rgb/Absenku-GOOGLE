import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import './otp-input.css';

export type OtpInputStatus = 'idle' | 'verifying' | 'error' | 'success';

export interface OtpInputProps {
  length?: number;
  value?: string;
  onChange?: (value: string) => void;
  onComplete?: (value: string) => void;
  numeric?: boolean;
  resendIn?: number;
  status?: OtpInputStatus;
  onResend?: () => void | Promise<void>;
  label?: string;
  errorMessage?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

const DEFAULT_ERROR_MESSAGE = 'Kode tidak valid. Silakan coba lagi.';
const BOX_GAP_PX = 8;

function sanitizeOtp(raw: string, numeric: boolean, length: number): string {
  const cleaned = numeric
    ? raw.replace(/\D+/g, '')
    : raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned.slice(0, length);
}

export function OtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  numeric = true,
  resendIn = 60,
  status = 'idle',
  onResend,
  label = 'Kode verifikasi',
  errorMessage = DEFAULT_ERROR_MESSAGE,
  disabled = false,
  autoFocus = false,
  className = '',
}: OtpInputProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [internalValue, setInternalValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.max(0, resendIn));
  const [resending, setResending] = useState(false);
  const prevStatusRef = useRef<OtpInputStatus>(status);
  const lastCompletedRef = useRef('');

  const isControlled = value !== undefined;
  const code = (isControlled ? value : internalValue).slice(0, length);
  const isLocked = disabled || status === 'verifying' || status === 'success';
  const activeIndex = focused ? Math.min(code.length, length - 1) : -1;

  useEffect(() => {
    setSecondsLeft(Math.max(0, resendIn));
  }, [resendIn]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(timer);
  }, [autoFocus]);

  const commitValue = useCallback(
    (next: string) => {
      const sanitized = sanitizeOtp(next, numeric, length);
      if (!isControlled) setInternalValue(sanitized);
      onChange?.(sanitized);
      if (sanitized.length === length) {
        if (lastCompletedRef.current !== sanitized) {
          lastCompletedRef.current = sanitized;
          onComplete?.(sanitized);
        }
      } else {
        lastCompletedRef.current = '';
      }
    },
    [isControlled, length, numeric, onChange, onComplete]
  );

  const commitValueRef = useRef(commitValue);
  commitValueRef.current = commitValue;

  useEffect(() => {
    const previous = prevStatusRef.current;
    prevStatusRef.current = status;
    if (status === 'error' && previous !== 'error') {
      commitValueRef.current('');
      setShaking(true);
      const timer = window.setTimeout(() => setShaking(false), 460);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [status]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    commitValue(event.target.value);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = sanitizeOtp(event.clipboardData.getData('text'), numeric, length);
    if (!pasted) return;
    event.preventDefault();
    if (pasted.length >= length) {
      commitValue(pasted.slice(0, length));
      return;
    }
    const input = inputRef.current;
    const start = input?.selectionStart ?? code.length;
    const end = input?.selectionEnd ?? code.length;
    const next = `${code.slice(0, start)}${pasted}${code.slice(end)}`;
    commitValue(next);
    const caret = Math.min(length, start + pasted.length);
    window.requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(caret, caret);
    });
  };

  const handleResend = async () => {
    if (!onResend || secondsLeft > 0 || resending || isLocked) return;
    setResending(true);
    try {
      await onResend();
      setSecondsLeft(Math.max(0, resendIn));
    } catch {
      // Feedback for failed resend requests is handled by the parent flow.
    } finally {
      setResending(false);
    }
  };

  const ringStyle: React.CSSProperties = {
    width: `calc((100% - ${(length - 1) * BOX_GAP_PX}px) / ${length})`,
    transform: `translateX(calc(${activeIndex * 100}% + ${activeIndex * BOX_GAP_PX}px))`,
  };

  const fieldStyle = {
    '--ui-otp-length': length,
  } as React.CSSProperties;

  return (
    <div
      className={`ui-otp ${className}`.trim()}
      data-status={status}
      data-focused={focused ? 'true' : 'false'}
    >
      <div className="ui-otp__header">
        <label htmlFor={inputId} className="ui-otp__label">
          {label}
        </label>
        <span className="ui-otp__hint">{length} digit</span>
      </div>

      {status === 'success' ? (
        <div className="ui-otp__pill" role="status" aria-live="polite">
          <span className="ui-otp__pill-check" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.2 4.2L19 7" />
            </svg>
          </span>
          <span>Terverifikasi</span>
        </div>
      ) : (
        <>
          <div
            className={`ui-otp__field ${shaking ? 'ui-otp--shake' : ''}`.trim()}
            style={fieldStyle}
          >
            <div className="ui-otp__boxes">
              {activeIndex >= 0 && (
                <span
                  className="ui-otp__focus-ring"
                  style={ringStyle}
                  aria-hidden="true"
                />
              )}
              {Array.from({ length }, (_, index) => {
                const digit = code[index] ?? '';
                return (
                  <div
                    key={index}
                    className="ui-otp__box"
                    data-filled={digit ? 'true' : 'false'}
                    data-active={index === activeIndex ? 'true' : 'false'}
                    aria-hidden="true"
                  >
                    {digit && (
                      <span key={`${digit}-${index}`} className="ui-otp__digit">
                        {digit}
                      </span>
                    )}
                    {status === 'verifying' && (
                      <span
                        className="ui-otp__shimmer"
                        style={{ animationDelay: `${index * 70}ms` }}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <input
              ref={inputRef}
              id={inputId}
              className="ui-otp__native"
              type="text"
              value={code}
              onChange={handleChange}
              onPaste={handlePaste}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              inputMode={numeric ? 'numeric' : 'text'}
              pattern={numeric ? '[0-9]*' : undefined}
              autoComplete="one-time-code"
              autoCorrect="off"
              autoCapitalize={numeric ? 'off' : 'characters'}
              spellCheck={false}
              maxLength={length}
              disabled={isLocked}
              aria-label={label}
              aria-invalid={status === 'error'}
              aria-describedby={status === 'error' ? `${inputId}-error` : undefined}
            />
          </div>

          {status === 'error' && (
            <p id={`${inputId}-error`} className="ui-otp__error" role="alert">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4.5" />
                <path d="M12 16h.01" />
              </svg>
              <span>{errorMessage}</span>
            </p>
          )}

          <div className="ui-otp__footer">
            <span>Belum menerima kode?</span>
            <button
              type="button"
              className="ui-otp__resend"
              onClick={() => void handleResend()}
              disabled={secondsLeft > 0 || resending || isLocked || !onResend}
            >
              {secondsLeft > 0
                ? `Kirim ulang dalam ${secondsLeft} detik`
                : resending
                  ? 'Mengirim ulang...'
                  : 'Kirim ulang kode'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
