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
  email?: string;
  password?: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeReturnTo(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value;
}

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, completeAuth } = useCareFlow();

  const returnTo = sanitizeReturnTo(searchParams.get("returnTo"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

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
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = "Enter your email address.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (!password) {
      errors.password = "Enter your password.";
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
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        user?: User;
        error?: string;
      } | null;

      if (!response.ok) {
        if (response.status === 401) {
          setFormError("Invalid email or password.");
          return;
        }
        if (response.status === 400 && data?.error) {
          setFormError(data.error);
          return;
        }
        setFormError("We could not sign you in right now. Please try again.");
        return;
      }

      if (!data?.user) {
        setFormError("We could not sign you in right now. Please try again.");
        return;
      }

      completedRef.current = true;
      await completeAuth(data.user, { returnTo, isNewAccount: false });
    } catch {
      setFormError("Unable to reach CareFlow right now. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={cx("auth-page")}>
      <div className={cx("auth-container")}>
        <section className={cx("auth-card")} aria-labelledby="login-heading">
          <header className={cx("auth-header")}>
            <h1 id="login-heading" className={cx("auth-title")}>
              Welcome back
            </h1>
            <p className={cx("auth-subtitle")}>
              Sign in to your CareFlow account to continue.
            </p>
          </header>

          <form className={cx("auth-form")} onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className={cx("auth-field")}>
              <label htmlFor="login-email" className={cx("auth-label")}>
                Email Address
              </label>
              <input
                id="login-email"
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
                aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                className={`${cx("auth-input")} ${fieldErrors.email ? cx("auth-input-error") : ""}`}
              />
              {fieldErrors.email && (
                <p id="login-email-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className={cx("auth-field")}>
              <label htmlFor="login-password" className={cx("auth-label")}>
                Password
              </label>
              <div className={cx("auth-input-wrap")}>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                    if (formError) setFormError("");
                  }}
                  placeholder="Your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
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
                <p id="login-password-error" className={cx("auth-field-error")} role="alert">
                  {fieldErrors.password}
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
              {submitting ? "Signing In…" : "Sign In"}
            </button>
          </form>

          <div className={cx("auth-footer")}>
            {returnTo ? (
              <p className={cx("auth-footer-row")}>
                <span>Need a patient account?</span>
                <Link
                  href={`/register?returnTo=${encodeURIComponent(returnTo)}`}
                  className={cx("auth-footer-link")}
                >
                  Create Patient Account
                </Link>
              </p>
            ) : null}
            <p className={cx("auth-footer-row")}>
              <span>New to CareFlow?</span>
              <Link href="/get-started" className={cx("auth-footer-link")}>
                Get Started
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
