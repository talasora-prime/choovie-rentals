import type { ReactNode } from "react";
import { authHref } from "./auth-links";

const sora = "[font-family:var(--font-sora),ui-sans-serif,sans-serif]";
const libre = "[font-family:var(--font-libre),ui-sans-serif,sans-serif]";
const inter = "[font-family:var(--font-inter),ui-sans-serif,sans-serif]";

const posters = [
  { src: "/auth/posters/made.webp", alt: "Made poster", raised: false },
  { src: "/auth/posters/johnny-mnemonic.webp", alt: "Johnny Mnemonic poster", raised: true },
  { src: "/auth/posters/a-brighter-summer-day.webp", alt: "A Brighter Summer Day poster", raised: false },
] as const;

const motion =
  "transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 ease-out motion-reduce:transition-none motion-reduce:transform-none";
type AuthMode = "login" | "register" | "lost" | "reset";

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-8 items-center justify-center rounded-full text-[12px] font-bold leading-4 tracking-[0.48px] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] lg:h-7 lg:rounded-md lg:tracking-normal ${motion} ${libre} ${
        active ? "bg-[#f5b041] text-[#694500] shadow-[0px_1px_1px_rgba(0,0,0,0.05)] hover:text-[#694500]" : "text-[#d5c4af]"
      }`}
    >
      {children}
    </a>
  );
}

export function CompactAuth({
  mode,
  plan,
  nextPath = "/my-account",
  heading,
  lede,
  notice,
  children,
  footer,
  after,
}: {
  mode: AuthMode;
  plan: string | null;
  nextPath?: string;
  heading: string;
  lede?: ReactNode;
  notice?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  after?: ReactNode;
}) {
  const loginHref = authHref("/my-account", plan, nextPath);
  const registerHref = authHref("/my-account/register", plan, nextPath);
  return (
    <div className="px-5 py-8 sm:px-6 sm:py-12 md:px-8 xl:px-20">
      <div className="mx-auto w-full max-w-[350px] overflow-hidden rounded-xl border border-[rgba(50,52,66,0.6)] bg-[#010019] shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)] sm:max-w-[480px] md:max-w-[640px] lg:grid lg:min-h-[610px] lg:max-w-[896px] lg:grid-cols-2 lg:rounded-2xl lg:border-[rgba(39,41,55,0.6)] lg:bg-[#181b28] lg:shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)]">
        <section className="hidden min-w-0 flex-col bg-[#03002b] p-10 lg:flex lg:border-r lg:border-[rgba(39,41,55,0.6)]">
          <p className={`text-[10px] font-semibold uppercase leading-3 tracking-[1px] text-[#feba55] ${sora}`}>Choovie Rentals</p>
          <h1 className={`mt-8 text-[36px] font-semibold leading-10 tracking-[-0.9px] text-white ${sora}`}>
            <span className="whitespace-nowrap">
              Your next <span className="text-[#ce9143]">movie night</span>
            </span>
            <br /> starts here.
          </h1>
          <p className={`mt-3 text-base font-light leading-6 text-[#eba448] ${libre}`}>
            <span className="whitespace-nowrap">Movies, shows, and your next favorite—all in</span>
            <br /> one place.
          </p>
          <ul className="mt-10 flex items-end justify-between gap-3.5">
            {posters.map((poster) => (
              <li key={poster.src} className={poster.raised ? "w-[113px] -translate-y-3.5" : "w-[113px]"}>
                <img
                  src={poster.src}
                  alt={poster.alt}
                  width={400}
                  height={600}
                  className={`h-[168px] w-full rounded-lg object-cover transition-transform duration-200 ease-out hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none ${
                    poster.raised
                      ? "border border-[rgba(255,209,147,0.3)] shadow-[0px_20px_25px_-5px_rgba(0,0,0,0.1),0px_8px_10px_-6px_rgba(0,0,0,0.1)]"
                      : "border border-[rgba(39,41,55,0.8)] shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)]"
                  }`}
                />
              </li>
            ))}
          </ul>
          <p className={`mt-auto flex items-center gap-2 pt-8 text-xs font-light leading-4 text-[#d5c4af] ${libre}`}>
            <img src="/auth/shipping-badge.svg" alt="" width={15} height={14} className="h-3.5 w-[15px] shrink-0" />
            Free shipping & returns on all disc shipments
          </p>
        </section>
        <section className="min-w-0 bg-[#010019] px-[21px] py-[21px] lg:px-10 lg:py-[62px]">
          <div className="grid h-10 grid-cols-2 rounded-full border border-[rgba(50,52,66,0.6)] bg-[#0b0d1a] p-1 lg:h-[38px] lg:rounded-lg lg:border-[rgba(39,41,55,0.4)] lg:bg-[#1c1f2c]">
            <Tab href={loginHref} active={mode === "login"}>
              Login
            </Tab>
            <Tab href={registerHref} active={mode === "register"}>
              Create Account
            </Tab>
          </div>
          <h2 className={`mt-5 text-[22px] font-bold leading-[30px] tracking-[-0.55px] text-[#e0e1f4] lg:mt-8 lg:text-2xl lg:leading-8 lg:tracking-[-0.6px] lg:text-white ${sora}`}>
            {heading}
          </h2>
          {lede ? <div className={`mt-1 text-xs font-light leading-4 text-[#d5c4af] lg:leading-4 ${libre}`}>{lede}</div> : null}
          {notice ? <div className={`mt-3 text-xs font-light leading-4 text-[#d5c4af] ${libre}`}>{notice}</div> : null}
          <div className="mt-6">{children}</div>
          {footer ? <div className={`mt-6 border-t border-[rgba(39,41,55,0.4)] pt-6 text-center text-[11px] leading-[16.5px] text-[#9e8e7c] ${inter}`}>{footer}</div> : null}
          {after ? <div className={`mt-6 text-center text-sm font-light leading-5 ${sora}`}>{after}</div> : null}
        </section>
      </div>
    </div>
  );
}
