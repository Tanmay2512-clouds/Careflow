"use client";

import { FormEvent } from "react";
import Image from "next/image";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/hero-section.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type HomeHeroProps = {
  search: string;
  city: string;
  onSearchChange: (value: string) => void;
  onCityChange: (value: string) => void;
  onReset: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export function HomeHero({
  search,
  city,
  onSearchChange,
  onCityChange,
  onReset,
  onSubmit,
}: HomeHeroProps) {
  const hasFilters = Boolean(search.trim() || city.trim());

  return (
    <section className={cx("hero")} aria-labelledby="hero-heading">
      <div className={cx("container")}>
        <div className={cx("content")}>
          <span className={cx("badge")}>Healthcare, simplified.</span>

          <h1 id="hero-heading" className={cx("title")}>
            Find the right care,
            <span className={cx("titleAccent")}>without the wait.</span>
          </h1>

          <p className={cx("subtitle")}>
            Find clinics, book appointments and manage your visits in one place.
          </p>

          <form
            className={cx("searchForm")}
            role="search"
            aria-label="Clinic search"
            onSubmit={onSubmit}
          >
            <div className={cx("searchFields")}>
              <label className={cx("searchField")}>
                <input
                  type="text"
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  placeholder="Clinic or specialty"
                  aria-label="Search by clinic or specialty"
                />
              </label>

              <div className={cx("searchDivider")} aria-hidden="true" />

              <label className={`${cx("searchField")} ${cx("searchFieldLocation")}`}>
                <input
                  type="text"
                  value={city}
                  onChange={(event) => onCityChange(event.target.value)}
                  placeholder="Location"
                  aria-label="Search by city or location"
                />
              </label>
            </div>

            <div className={cx("searchActions")}>
              {hasFilters ? (
                <button
                  type="button"
                  className={cx("clearBtn")}
                  onClick={onReset}
                  aria-label="Clear search filters"
                >
                  Clear
                </button>
              ) : null}
              <button type="submit" className={cx("submitBtn")}>
                Find Care
              </button>
            </div>
          </form>

          <div className={cx("highlights")} aria-label="CareFlow highlights">
            <span className={cx("highlightItem")}>
              <Icon name="check" size={15} />
              <span>Clinic discovery</span>
            </span>
            <span className={cx("highlightItem")}>
              <Icon name="check" size={15} />
              <span>Digital queue tracking</span>
            </span>
          </div>
        </div>

        <div className={cx("visualWrap")} aria-hidden="true">
          <div className={cx("archStage")}>
            <div className={cx("mintArch")}>
              <Image
                src="/hero-doctor.svg"
                alt=""
                width={342}
                height={353}
                priority
                className={cx("doctorSvg")}
              />
            </div>

            <div className={`${cx("floatCard")} ${cx("appointmentsCard")}`}>
              <div className={cx("appointmentsHead")}>
                <span className={cx("appointmentsIcon")}>
                  <Icon name="calendar" size={18} />
                </span>
                <div>
                  <p className={cx("appointmentsTitle")}>Appointments</p>
                  <p className={cx("appointmentsSub")}>Book your visit</p>
                </div>
              </div>
              <div className={cx("skeletonBar")} />
            </div>

            <div className={`${cx("floatCard")} ${cx("queueCard")}`}>
              <p className={cx("queueEyebrow")}>Digital queue</p>
              <p className={cx("queueToken")}>Token #04</p>
              <div className={cx("queueTrack")}>
                <span className={cx("queueFill")} />
              </div>
              <p className={cx("queuePreviewLabel")}>Illustrative preview</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
