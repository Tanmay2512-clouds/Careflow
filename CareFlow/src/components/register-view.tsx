"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { User } from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import styles from "@/components/auth.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type FieldErrors = {
  name?: string;
  email?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeReturnTo(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value;
}

export function RegisterView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, completeAuth } = useCareFlow();

  const returnTo = sanitizeReturnTo(searchParams.get("returnTo"));
  const loginHref = returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : "/login";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const completedRef = useRef(false);

  useEffect(() => {
    if (authLoading || !user || completedRef.current) return;
    if (user.role === "STAFF") {
      router.replace("/staff/dashboard");
    } else {
      router.replace(returnTo ?? "/");
    }
  }, [authLoading, user, router, returnTo]);

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      errors.name = "Enter your full name.";
    } else if (trimmedName.length < 2) {
      errors.name = "Full name must be at least 2 characters.";
    } else if (trimmedName.length > 80) {
      errors.name = "Full name must be 80 characters or fewer.";
    }

    if (!trimmedEmail) {
      errors.email = "Enter your email address.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (trimmedPhone && (trimmedPhone.length < 6 || trimmedPhone.length > 20)) {
      errors.phone = "Enter a valid phone number (6–20 characters).";
    }

    if (!password) {
      errors.password = "Enter a password.";
    } else if (password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    } else if (password.length > 72) {
      errors.password = "Password must be 72 characters or fewer.";
    }

    if (!confirmPassword) {
      errors.confirmPassword = "Confirm your password.";
    } else if (confirmPassword !== password) {
      errors.confirmPassword = "Passwords do not match.";
    }

    return errors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setFormError("");
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          role: "PATIENT",
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        user?: User;
        error?: string;
      } | null;

      if (!response.ok) {
        if (response.status === 409) {
          const message = "An account with this email already exists.";
          setFieldErrors({ email: message });
          setFormError(message);
          return;
        }
        if (response.status === 400 && data?.error) {
          setFormError(data.error);
          return;
        }
        setFormError("We could not create your account right now. Please try again.");
        return;
      }

      if (!data?.user) {
        setFormError("We could not complete registration right now. Please try again.");
        return;
      }

      completedRef.current = true;
      await completeAuth(data.user, { returnTo, isNewAccount: true });
    } catch {
      setFormError("Unable to reach CareFlow right now. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={cx("auth-page")}>
      <div className={cx("auth-container")}>
        <section className={cx("auth-card")} aria-labelledby="register-heading">
          <header className={cx("auth-header")}>
            <h1 id="register-heading" className={cx("auth-title")}>
              Create your patient account
            </h1>
            <p className={cx("auth-subtitle")}>
              Join CareFlow to discover clinics, book appointments, and manage your healthcare visits.
            </p>
          </header>

          <form className={cx("auth-form")} onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className={cx("auth-field")}>
              <label htmlFor="register-name" className={cx("auth-label")}>
                Full Name
              </label>
              <input
                id="register-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  if (formError) setFormError("");
                }}
                placeholder="Your full name"
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "register-name-error" : undefined}
                className={`${cx("auth-input")} ${fieldErrors.name ? cx("auth-input-error") : ""}`}
              />
              {fieldErrors.name && (
                <p id="register-name-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div className={cx("auth-field")}>
              <label htmlFor="register-email" className={cx("auth-label")}>
                Email Address
              </label>
              <input
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  if (formError) setFormError("");
                }}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "register-email-error" : undefined}
                className={`${cx("auth-input")} ${fieldErrors.email ? cx("auth-input-error") : ""}`}
              />
              {fieldErrors.email && (
                <p id="register-email-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className={cx("auth-field")}>
              <label htmlFor="register-phone" className={cx("auth-label")}>
                Phone Number <span className={cx("auth-optional")}>(optional)</span>
              </label>
              <input
                id="register-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                  if (formError) setFormError("");
                }}
                placeholder="+91 98765 43210"
                aria-invalid={Boolean(fieldErrors.phone)}
                aria-describedby={fieldErrors.phone ? "register-phone-error" : undefined}
                className={`${cx("auth-input")} ${fieldErrors.phone ? cx("auth-input-error") : ""}`}
              />
              {fieldErrors.phone && (
                <p id="register-phone-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.phone}
                </p>
              )}
            </div>

            <div className={cx("auth-field")}>
              <label htmlFor="register-password" className={cx("auth-label")}>
                Password
              </label>
              <div className={cx("auth-input-wrap")}>
                <input
                  id="register-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                    if (formError) setFormError("");
                  }}
                  placeholder="At least 8 characters"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "register-password-error" : undefined}
                  className={`${cx("auth-input")} ${cx("auth-input-password")} ${
                    fieldErrors.password ? cx("auth-input-error") : ""
                  }`}
                />
                <button
                  type="button"
                  className={cx("auth-toggle-btn")}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {fieldErrors.password && (
                <p id="register-password-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div className={cx("auth-field")}>
              <label htmlFor="register-confirm-password" className={cx("auth-label")}>
                Confirm Password
              </label>
              <div className={cx("auth-input-wrap")}>
                <input
                  id="register-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }
                    if (formError) setFormError("");
                  }}
                  placeholder="Re-enter your password"
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword ? "register-confirm-password-error" : undefined
                  }
                  className={`${cx("auth-input")} ${cx("auth-input-password")} ${
                    fieldErrors.confirmPassword ? cx("auth-input-error") : ""
                  }`}
                />
                <button
                  type="button"
                  className={cx("auth-toggle-btn")}
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  aria-pressed={showConfirmPassword}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                >
                  {showConfirmPassword ? "Hide" : "Show"}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p id="register-confirm-password-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            {formError && (
              <p className={cx("auth-form-error")} role="alert">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`button button-primary button-full ${cx("auth-submit-btn")}`}
            >
              {submitting ? "Creating Account…" : "Create Account"}
            </button>
          </form>

          <div className={cx("auth-footer")}>
            <p className={cx("auth-footer-row")}>
              <span>Already have an account?</span>
              <Link href={loginHref} className={cx("auth-footer-link")}>
                Sign In
              </Link>
            </p>
            <p className={cx("auth-footer-row")}>
              <Link href="/get-started" className={cx("auth-footer-link")}>
                ← Back to Get Started
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
