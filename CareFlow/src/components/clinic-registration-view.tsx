"use client";

import { KeyboardEvent, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/clinic-registration.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

const STEPS = [
  { id: 1, label: "Clinic Information" },
  { id: 2, label: "Administrator Details" },
  { id: 3, label: "Review and Submit" },
] as const;

const CLINIC_TYPES = [
  "General Clinic",
  "Specialty Clinic",
  "Multi-specialty Clinic",
  "Dental Clinic",
  "Other",
] as const;

const COMMON_SPECIALTIES = [
  "General Medicine",
  "Cardiology",
  "Paediatrics",
  "Dermatology",
  "Orthopaedics",
  "ENT",
  "Gynaecology",
  "Dentistry",
  "Ophthalmology",
  "Physiotherapy",
] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9\s()-]{6,20}$/;
const PIN_PATTERN = /^\d{6}$/;

type Step = 1 | 2 | 3;

type ClinicFormState = {
  clinicName: string;
  clinicType: string;
  specialties: string[];
  clinicEmail: string;
  clinicPhone: string;
  streetAddress: string;
  city: string;
  state: string;
  pinCode: string;
};

type AdminFormState = {
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  password: string;
  confirmPassword: string;
};

type ClinicFieldErrors = Partial<Record<keyof ClinicFormState, string>>;
type AdminFieldErrors = Partial<Record<keyof AdminFormState, string>>;

export function ClinicRegistrationView() {
  const [step, setStep] = useState<Step>(1);
  const [highestStepReached, setHighestStepReached] = useState<Step>(1);

  const [clinicData, setClinicData] = useState<ClinicFormState>({
    clinicName: "",
    clinicType: "",
    specialties: [],
    clinicEmail: "",
    clinicPhone: "",
    streetAddress: "",
    city: "",
    state: "",
    pinCode: "",
  });
  const [customSpecialty, setCustomSpecialty] = useState("");

  const [adminData, setAdminData] = useState<AdminFormState>({
    fullName: "",
    email: "",
    phone: "",
    designation: "",
    password: "",
    confirmPassword: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [clinicErrors, setClinicErrors] = useState<ClinicFieldErrors>({});
  const [adminErrors, setAdminErrors] = useState<AdminFieldErrors>({});

  const updateClinicField = <K extends keyof ClinicFormState>(
    field: K,
    value: ClinicFormState[K],
  ) => {
    setClinicData((prev) => ({ ...prev, [field]: value }));
    setClinicErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const updateAdminField = <K extends keyof AdminFormState>(
    field: K,
    value: AdminFormState[K],
  ) => {
    setAdminData((prev) => ({ ...prev, [field]: value }));
    setAdminErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const toggleSpecialty = (specialty: string) => {
    const exists = clinicData.specialties.some(
      (item) => item.toLowerCase() === specialty.toLowerCase(),
    );
    const next = exists
      ? clinicData.specialties.filter((item) => item.toLowerCase() !== specialty.toLowerCase())
      : [...clinicData.specialties, specialty];
    updateClinicField("specialties", next);
  };

  const addCustomSpecialty = () => {
    const clean = customSpecialty.trim();
    if (!clean) return;
    if (clean.length > 40) {
      setClinicErrors((prev) => ({
        ...prev,
        specialties: "Each specialty must be 40 characters or fewer.",
      }));
      return;
    }
    if (
      !clinicData.specialties.some((item) => item.toLowerCase() === clean.toLowerCase()) &&
      clinicData.specialties.length < 20
    ) {
      updateClinicField("specialties", [...clinicData.specialties, clean]);
    }
    setCustomSpecialty("");
  };

  const handleSpecialtyKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addCustomSpecialty();
    }
  };

  const validateStep1 = (): ClinicFieldErrors => {
    const errors: ClinicFieldErrors = {};
    const name = clinicData.clinicName.trim();
    const email = clinicData.clinicEmail.trim();
    const phone = clinicData.clinicPhone.trim();
    const address = clinicData.streetAddress.trim();
    const city = clinicData.city.trim();
    const state = clinicData.state.trim();
    const pin = clinicData.pinCode.trim();

    if (!name) {
      errors.clinicName = "Enter the clinic name.";
    } else if (name.length < 2 || name.length > 120) {
      errors.clinicName = "Clinic name must be between 2 and 120 characters.";
    }

    if (!clinicData.clinicType) {
      errors.clinicType = "Select a clinic type.";
    }

    if (clinicData.specialties.length === 0) {
      errors.specialties = "Select or add at least one medical specialty.";
    }

    if (!email) {
      errors.clinicEmail = "Enter the clinic email address.";
    } else if (!EMAIL_PATTERN.test(email)) {
      errors.clinicEmail = "Enter a valid clinic email address.";
    }

    if (!phone) {
      errors.clinicPhone = "Enter the clinic phone number.";
    } else if (!PHONE_PATTERN.test(phone) || phone.replace(/\D/g, "").length < 6) {
      errors.clinicPhone = "Enter a valid clinic phone number (6–20 characters).";
    }

    if (!address) {
      errors.streetAddress = "Enter the clinic street address.";
    } else if (address.length < 3 || address.length > 200) {
      errors.streetAddress = "Street address must be between 3 and 200 characters.";
    }

    if (!city) {
      errors.city = "Enter the city.";
    } else if (city.length < 2 || city.length > 80) {
      errors.city = "City must be between 2 and 80 characters.";
    }

    if (!state) {
      errors.state = "Enter the state.";
    } else if (state.length < 2 || state.length > 80) {
      errors.state = "State must be between 2 and 80 characters.";
    }

    if (!pin) {
      errors.pinCode = "Enter the 6-digit PIN code.";
    } else if (!PIN_PATTERN.test(pin)) {
      errors.pinCode = "Enter a valid 6-digit PIN code.";
    }

    return errors;
  };

  const validateStep2 = (): AdminFieldErrors => {
    const errors: AdminFieldErrors = {};
    const name = adminData.fullName.trim();
    const email = adminData.email.trim();
    const phone = adminData.phone.trim();
    const designation = adminData.designation.trim();

    if (!name) {
      errors.fullName = "Enter the administrator's full name.";
    } else if (name.length < 2 || name.length > 80) {
      errors.fullName = "Full name must be between 2 and 80 characters.";
    }

    if (!email) {
      errors.email = "Enter the administrator email address.";
    } else if (!EMAIL_PATTERN.test(email)) {
      errors.email = "Enter a valid email address.";
    }

    if (!phone) {
      errors.phone = "Enter the administrator phone number.";
    } else if (!PHONE_PATTERN.test(phone) || phone.replace(/\D/g, "").length < 6) {
      errors.phone = "Enter a valid phone number (6–20 characters).";
    }

    if (designation.length > 80) {
      errors.designation = "Designation must be 80 characters or fewer.";
    }

    if (!adminData.password) {
      errors.password = "Enter a password.";
    } else if (adminData.password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    } else if (adminData.password.length > 72) {
      errors.password = "Password must be 72 characters or fewer.";
    }

    if (!adminData.confirmPassword) {
      errors.confirmPassword = "Confirm your password.";
    } else if (adminData.confirmPassword !== adminData.password) {
      errors.confirmPassword = "Passwords do not match.";
    }

    return errors;
  };

  const goToStep2 = () => {
    const errors = validateStep1();
    if (Object.keys(errors).length > 0) {
      setClinicErrors(errors);
      return;
    }
    setClinicErrors({});
    setStep(2);
    setHighestStepReached((prev) => (prev < 2 ? 2 : prev));
  };

  const goToStep3 = () => {
    const errors = validateStep2();
    if (Object.keys(errors).length > 0) {
      setAdminErrors(errors);
      return;
    }
    setAdminErrors({});
    setStep(3);
    setHighestStepReached(3);
  };

  const customSpecialtiesSelected = clinicData.specialties.filter(
    (spec) => !COMMON_SPECIALTIES.some((c) => c.toLowerCase() === spec.toLowerCase()),
  );

  return (
    <div className={cx("cr-page")}>
      <div className={cx("cr-container")}>
        <header className={cx("cr-header")}>
          <Link href="/get-started" className={cx("cr-back-link")}>
            ← Back to Get Started
          </Link>
          <h1 className={cx("cr-title")}>Register your clinic</h1>
          <p className={cx("cr-subtitle")}>
            Join CareFlow to manage your clinic, appointments, doctors, and patient queues in one
            place.
          </p>
        </header>

        {/* Three-step Progress Indicator */}
        <ol className={cx("cr-stepper")} aria-label="Clinic registration steps">
          {STEPS.map((item) => {
            const isCurrent = step === item.id;
            const isCompleted = step > item.id || (highestStepReached > item.id && item.id < step);
            const canClickStep = item.id < step;
            const stepClass = isCurrent
              ? `${cx("cr-step")} ${cx("cr-step-current")}`
              : isCompleted
                ? `${cx("cr-step")} ${cx("cr-step-done")}`
                : cx("cr-step");

            const content = (
              <>
                <span className={cx("cr-step-badge")} aria-hidden="true">
                  {isCompleted ? <Icon name="check" size={15} /> : item.id}
                </span>
                <span className={cx("cr-step-label")}>{item.label}</span>
              </>
            );

            return (
              <li
                key={item.id}
                className={stepClass}
                aria-current={isCurrent ? "step" : undefined}
              >
                {canClickStep ? (
                  <button
                    type="button"
                    className={cx("cr-step-button")}
                    onClick={() => setStep(item.id)}
                  >
                    {content}
                  </button>
                ) : (
                  content
                )}
              </li>
            );
          })}
        </ol>

        <section className={cx("cr-card")} aria-label={STEPS[step - 1].label}>
          {step === 1 && (
            <div>
              <div className={cx("cr-section-head")}>
                <h2 className={cx("cr-section-title")}>Step 1 — Clinic Information</h2>
                <p className={cx("cr-section-desc")}>
                  Enter your clinic&apos;s public profile details, specialties, and address.
                </p>
              </div>

              <div className={cx("cr-form-grid")}>
                <div className={`${cx("cr-field")} ${cx("cr-field-full")}`}>
                  <label htmlFor="clinic-name" className={cx("cr-label")}>
                    Clinic Name
                  </label>
                  <input
                    id="clinic-name"
                    name="clinicName"
                    type="text"
                    autoComplete="organization"
                    required
                    value={clinicData.clinicName}
                    onChange={(event) => updateClinicField("clinicName", event.target.value)}
                    placeholder="e.g. CareWell Medical Center"
                    aria-invalid={Boolean(clinicErrors.clinicName)}
                    aria-describedby={clinicErrors.clinicName ? "clinic-name-error" : undefined}
                    className={`${cx("cr-input")} ${
                      clinicErrors.clinicName ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.clinicName && (
                    <p id="clinic-name-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.clinicName}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="clinic-type" className={cx("cr-label")}>
                    Clinic Type
                  </label>
                  <select
                    id="clinic-type"
                    name="clinicType"
                    required
                    value={clinicData.clinicType}
                    onChange={(event) => updateClinicField("clinicType", event.target.value)}
                    aria-invalid={Boolean(clinicErrors.clinicType)}
                    aria-describedby={clinicErrors.clinicType ? "clinic-type-error" : undefined}
                    className={`${cx("cr-select")} ${
                      clinicErrors.clinicType ? cx("cr-input-error") : ""
                    }`}
                  >
                    <option value="">Select clinic type</option>
                    {CLINIC_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                  {clinicErrors.clinicType && (
                    <p id="clinic-type-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.clinicType}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="clinic-email" className={cx("cr-label")}>
                    Clinic Email Address
                  </label>
                  <input
                    id="clinic-email"
                    name="clinicEmail"
                    type="email"
                    autoComplete="email"
                    required
                    value={clinicData.clinicEmail}
                    onChange={(event) => updateClinicField("clinicEmail", event.target.value)}
                    placeholder="frontdesk@clinic.example"
                    aria-invalid={Boolean(clinicErrors.clinicEmail)}
                    aria-describedby={clinicErrors.clinicEmail ? "clinic-email-error" : undefined}
                    className={`${cx("cr-input")} ${
                      clinicErrors.clinicEmail ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.clinicEmail && (
                    <p id="clinic-email-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.clinicEmail}
                    </p>
                  )}
                </div>

                <div className={`${cx("cr-field")} ${cx("cr-field-full")}`}>
                  <span className={cx("cr-label")}>Medical Specialties</span>
                  <div
                    className={cx("cr-specialty-chips")}
                    role="group"
                    aria-label="Medical specialties"
                  >
                    {COMMON_SPECIALTIES.map((specialty) => {
                      const active = clinicData.specialties.some(
                        (s) => s.toLowerCase() === specialty.toLowerCase(),
                      );
                      return (
                        <button
                          key={specialty}
                          type="button"
                          aria-pressed={active}
                          className={`${cx("cr-specialty-chip")} ${
                            active ? cx("cr-specialty-chip-active") : ""
                          }`}
                          onClick={() => toggleSpecialty(specialty)}
                        >
                          {active && <Icon name="check" size={14} />}
                          <span>{specialty}</span>
                        </button>
                      );
                    })}
                    {customSpecialtiesSelected.map((specialty) => (
                      <button
                        key={specialty}
                        type="button"
                        aria-pressed="true"
                        className={`${cx("cr-specialty-chip")} ${cx("cr-specialty-chip-active")}`}
                        onClick={() => toggleSpecialty(specialty)}
                      >
                        <Icon name="check" size={14} />
                        <span>{specialty}</span>
                      </button>
                    ))}
                  </div>
                  <div className={cx("cr-custom-spec-row")}>
                    <input
                      id="custom-specialty"
                      type="text"
                      value={customSpecialty}
                      onChange={(event) => setCustomSpecialty(event.target.value)}
                      onKeyDown={handleSpecialtyKeyDown}
                      placeholder="Add another specialty (optional)"
                      aria-label="Add another medical specialty"
                      className={cx("cr-input")}
                    />
                    <button
                      type="button"
                      className={cx("cr-add-spec-btn")}
                      onClick={addCustomSpecialty}
                    >
                      Add Specialty
                    </button>
                  </div>
                  {clinicErrors.specialties && (
                    <p className={cx("cr-field-error")} role="alert">
                      {clinicErrors.specialties}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="clinic-phone" className={cx("cr-label")}>
                    Clinic Phone Number
                  </label>
                  <input
                    id="clinic-phone"
                    name="clinicPhone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={clinicData.clinicPhone}
                    onChange={(event) => updateClinicField("clinicPhone", event.target.value)}
                    placeholder="+91 22 4000 1234"
                    aria-invalid={Boolean(clinicErrors.clinicPhone)}
                    aria-describedby={clinicErrors.clinicPhone ? "clinic-phone-error" : undefined}
                    className={`${cx("cr-input")} ${
                      clinicErrors.clinicPhone ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.clinicPhone && (
                    <p id="clinic-phone-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.clinicPhone}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="clinic-pin" className={cx("cr-label")}>
                    PIN Code
                  </label>
                  <input
                    id="clinic-pin"
                    name="pinCode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={6}
                    required
                    value={clinicData.pinCode}
                    onChange={(event) => updateClinicField("pinCode", event.target.value)}
                    placeholder="400001"
                    aria-invalid={Boolean(clinicErrors.pinCode)}
                    aria-describedby={clinicErrors.pinCode ? "clinic-pin-error" : undefined}
                    className={`${cx("cr-input")} ${
                      clinicErrors.pinCode ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.pinCode && (
                    <p id="clinic-pin-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.pinCode}
                    </p>
                  )}
                </div>

                <div className={`${cx("cr-field")} ${cx("cr-field-full")}`}>
                  <label htmlFor="clinic-street" className={cx("cr-label")}>
                    Street Address
                  </label>
                  <input
                    id="clinic-street"
                    name="streetAddress"
                    type="text"
                    autoComplete="street-address"
                    required
                    value={clinicData.streetAddress}
                    onChange={(event) => updateClinicField("streetAddress", event.target.value)}
                    placeholder="Building, street name, and locality"
                    aria-invalid={Boolean(clinicErrors.streetAddress)}
                    aria-describedby={
                      clinicErrors.streetAddress ? "clinic-street-error" : undefined
                    }
                    className={`${cx("cr-input")} ${
                      clinicErrors.streetAddress ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.streetAddress && (
                    <p id="clinic-street-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.streetAddress}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="clinic-city" className={cx("cr-label")}>
                    City
                  </label>
                  <input
                    id="clinic-city"
                    name="city"
                    type="text"
                    autoComplete="address-level2"
                    required
                    value={clinicData.city}
                    onChange={(event) => updateClinicField("city", event.target.value)}
                    placeholder="e.g. Mumbai"
                    aria-invalid={Boolean(clinicErrors.city)}
                    aria-describedby={clinicErrors.city ? "clinic-city-error" : undefined}
                    className={`${cx("cr-input")} ${
                      clinicErrors.city ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.city && (
                    <p id="clinic-city-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.city}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="clinic-state" className={cx("cr-label")}>
                    State
                  </label>
                  <input
                    id="clinic-state"
                    name="state"
                    type="text"
                    autoComplete="address-level1"
                    required
                    value={clinicData.state}
                    onChange={(event) => updateClinicField("state", event.target.value)}
                    placeholder="e.g. Maharashtra"
                    aria-invalid={Boolean(clinicErrors.state)}
                    aria-describedby={clinicErrors.state ? "clinic-state-error" : undefined}
                    className={`${cx("cr-input")} ${
                      clinicErrors.state ? cx("cr-input-error") : ""
                    }`}
                  />
                  {clinicErrors.state && (
                    <p id="clinic-state-error" className={cx("cr-field-error")} role="alert">
                      {clinicErrors.state}
                    </p>
                  )}
                </div>
              </div>

              <div className={`${cx("cr-actions")} ${cx("cr-actions-end")}`}>
                <button type="button" className={cx("cr-btn-primary")} onClick={goToStep2}>
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <div className={cx("cr-section-head")}>
                <h2 className={cx("cr-section-title")}>Step 2 — Administrator Details</h2>
                <p className={cx("cr-section-desc")}>
                  Your administrator account will be used to manage your clinic after the required
                  verification process.
                </p>
              </div>

              <div className={cx("cr-form-grid")}>
                <div className={cx("cr-field")}>
                  <label htmlFor="admin-name" className={cx("cr-label")}>
                    Full Name
                  </label>
                  <input
                    id="admin-name"
                    name="adminName"
                    type="text"
                    autoComplete="name"
                    required
                    value={adminData.fullName}
                    onChange={(event) => updateAdminField("fullName", event.target.value)}
                    placeholder="Administrator full name"
                    aria-invalid={Boolean(adminErrors.fullName)}
                    aria-describedby={adminErrors.fullName ? "admin-name-error" : undefined}
                    className={`${cx("cr-input")} ${
                      adminErrors.fullName ? cx("cr-input-error") : ""
                    }`}
                  />
                  {adminErrors.fullName && (
                    <p id="admin-name-error" className={cx("cr-field-error")} role="alert">
                      {adminErrors.fullName}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="admin-designation" className={cx("cr-label")}>
                    Designation <span className={cx("cr-optional")}>(optional)</span>
                  </label>
                  <input
                    id="admin-designation"
                    name="designation"
                    type="text"
                    autoComplete="organization-title"
                    value={adminData.designation}
                    onChange={(event) => updateAdminField("designation", event.target.value)}
                    placeholder="e.g. Clinic Director"
                    aria-invalid={Boolean(adminErrors.designation)}
                    aria-describedby={
                      adminErrors.designation ? "admin-designation-error" : undefined
                    }
                    className={`${cx("cr-input")} ${
                      adminErrors.designation ? cx("cr-input-error") : ""
                    }`}
                  />
                  {adminErrors.designation && (
                    <p id="admin-designation-error" className={cx("cr-field-error")} role="alert">
                      {adminErrors.designation}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="admin-email" className={cx("cr-label")}>
                    Email Address
                  </label>
                  <input
                    id="admin-email"
                    name="adminEmail"
                    type="email"
                    autoComplete="email"
                    required
                    value={adminData.email}
                    onChange={(event) => updateAdminField("email", event.target.value)}
                    placeholder="admin@clinic.example"
                    aria-invalid={Boolean(adminErrors.email)}
                    aria-describedby={adminErrors.email ? "admin-email-error" : undefined}
                    className={`${cx("cr-input")} ${
                      adminErrors.email ? cx("cr-input-error") : ""
                    }`}
                  />
                  {adminErrors.email && (
                    <p id="admin-email-error" className={cx("cr-field-error")} role="alert">
                      {adminErrors.email}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="admin-phone" className={cx("cr-label")}>
                    Phone Number
                  </label>
                  <input
                    id="admin-phone"
                    name="adminPhone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={adminData.phone}
                    onChange={(event) => updateAdminField("phone", event.target.value)}
                    placeholder="+91 98765 43210"
                    aria-invalid={Boolean(adminErrors.phone)}
                    aria-describedby={adminErrors.phone ? "admin-phone-error" : undefined}
                    className={`${cx("cr-input")} ${
                      adminErrors.phone ? cx("cr-input-error") : ""
                    }`}
                  />
                  {adminErrors.phone && (
                    <p id="admin-phone-error" className={cx("cr-field-error")} role="alert">
                      {adminErrors.phone}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="admin-password" className={cx("cr-label")}>
                    Password
                  </label>
                  <div className={cx("cr-input-wrap")}>
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={adminData.password}
                      onChange={(event) => updateAdminField("password", event.target.value)}
                      placeholder="At least 8 characters"
                      aria-invalid={Boolean(adminErrors.password)}
                      aria-describedby={adminErrors.password ? "admin-password-error" : undefined}
                      className={`${cx("cr-input")} ${cx("cr-input-password")} ${
                        adminErrors.password ? cx("cr-input-error") : ""
                      }`}
                    />
                    <button
                      type="button"
                      className={cx("cr-toggle-btn")}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {adminErrors.password && (
                    <p id="admin-password-error" className={cx("cr-field-error")} role="alert">
                      {adminErrors.password}
                    </p>
                  )}
                </div>

                <div className={cx("cr-field")}>
                  <label htmlFor="admin-confirm-password" className={cx("cr-label")}>
                    Confirm Password
                  </label>
                  <div className={cx("cr-input-wrap")}>
                    <input
                      id="admin-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={adminData.confirmPassword}
                      onChange={(event) =>
                        updateAdminField("confirmPassword", event.target.value)
                      }
                      placeholder="Re-enter your password"
                      aria-invalid={Boolean(adminErrors.confirmPassword)}
                      aria-describedby={
                        adminErrors.confirmPassword ? "admin-confirm-password-error" : undefined
                      }
                      className={`${cx("cr-input")} ${cx("cr-input-password")} ${
                        adminErrors.confirmPassword ? cx("cr-input-error") : ""
                      }`}
                    />
                    <button
                      type="button"
                      className={cx("cr-toggle-btn")}
                      aria-label={
                        showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                      }
                      aria-pressed={showConfirmPassword}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                    >
                      {showConfirmPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {adminErrors.confirmPassword && (
                    <p
                      id="admin-confirm-password-error"
                      className={cx("cr-field-error")}
                      role="alert"
                    >
                      {adminErrors.confirmPassword}
                    </p>
                  )}
                </div>
              </div>

              <div className={cx("cr-actions")}>
                <button
                  type="button"
                  className={cx("cr-btn-secondary")}
                  onClick={() => setStep(1)}
                >
                  Back
                </button>
                <button type="button" className={cx("cr-btn-primary")} onClick={goToStep3}>
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <div className={cx("cr-section-head")}>
                <h2 className={cx("cr-section-title")}>Step 3 — Review and Submit</h2>
                <p className={cx("cr-section-desc")}>
                  Review your clinic and administrator details before submission.
                </p>
              </div>

              <div className={cx("cr-info-banner")} role="note">
                Clinic registration requires verification before your clinic becomes publicly
                available on CareFlow.
              </div>

              <div className={cx("cr-review-stack")}>
                <section className={cx("cr-review-section")} aria-labelledby="review-clinic-title">
                  <div className={cx("cr-review-head")}>
                    <h3 id="review-clinic-title" className={cx("cr-review-title")}>
                      Clinic Information
                    </h3>
                    <button
                      type="button"
                      className={cx("cr-edit-btn")}
                      onClick={() => setStep(1)}
                    >
                      Edit
                    </button>
                  </div>

                  <dl className={cx("cr-review-list")}>
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Clinic name</dt>
                      <dd className={cx("cr-review-value")}>{clinicData.clinicName.trim()}</dd>
                    </div>
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Clinic type</dt>
                      <dd className={cx("cr-review-value")}>{clinicData.clinicType}</dd>
                    </div>
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Clinic email</dt>
                      <dd className={cx("cr-review-value")}>{clinicData.clinicEmail.trim()}</dd>
                    </div>
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Clinic phone</dt>
                      <dd className={cx("cr-review-value")}>{clinicData.clinicPhone.trim()}</dd>
                    </div>
                    <div className={`${cx("cr-review-item")} ${cx("cr-review-item-full")}`}>
                      <dt className={cx("cr-review-label")}>Address</dt>
                      <dd className={cx("cr-review-value")}>
                        {clinicData.streetAddress.trim()}, {clinicData.city.trim()},{" "}
                        {clinicData.state.trim()} – {clinicData.pinCode.trim()}
                      </dd>
                    </div>
                    <div className={`${cx("cr-review-item")} ${cx("cr-review-item-full")}`}>
                      <dt className={cx("cr-review-label")}>Specialties</dt>
                      <dd className={cx("cr-review-value")}>
                        <div className={cx("cr-review-tags")}>
                          {clinicData.specialties.map((spec) => (
                            <span key={spec} className={cx("cr-review-tag")}>
                              {spec}
                            </span>
                          ))}
                        </div>
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className={cx("cr-review-section")} aria-labelledby="review-admin-title">
                  <div className={cx("cr-review-head")}>
                    <h3 id="review-admin-title" className={cx("cr-review-title")}>
                      Administrator Information
                    </h3>
                    <button
                      type="button"
                      className={cx("cr-edit-btn")}
                      onClick={() => setStep(2)}
                    >
                      Edit
                    </button>
                  </div>

                  <dl className={cx("cr-review-list")}>
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Full name</dt>
                      <dd className={cx("cr-review-value")}>{adminData.fullName.trim()}</dd>
                    </div>
                    {adminData.designation.trim() && (
                      <div className={cx("cr-review-item")}>
                        <dt className={cx("cr-review-label")}>Designation</dt>
                        <dd className={cx("cr-review-value")}>{adminData.designation.trim()}</dd>
                      </div>
                    )}
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Email address</dt>
                      <dd className={cx("cr-review-value")}>{adminData.email.trim()}</dd>
                    </div>
                    <div className={cx("cr-review-item")}>
                      <dt className={cx("cr-review-label")}>Phone number</dt>
                      <dd className={cx("cr-review-value")}>{adminData.phone.trim()}</dd>
                    </div>
                  </dl>
                </section>

                <div className={cx("cr-unavailable-banner")} role="status">
                  Online clinic registration submission is not yet available. Backend support for
                  pending-verification clinic onboarding is required before applications can be
                  submitted.
                </div>
              </div>

              <div className={cx("cr-actions")}>
                <button
                  type="button"
                  className={cx("cr-btn-secondary")}
                  onClick={() => setStep(2)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className={cx("cr-btn-primary")}
                  disabled
                  aria-disabled="true"
                >
                  Submit Registration
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
