// Line icons of the header, drawn here so they cost no script.
const line = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const SearchIcon = () => <svg {...line}><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.6 15.6 4.6 4.6" /></svg>;
/** Discs standing in a row, like on the shelf. */
export const QueueIcon = () => <svg {...line}><path d="M3.5 20.5h17M5.5 5v12.5M10 5v12.5M14.2 5.6l3.9 11.6" strokeWidth="2.6" /></svg>;
export const UserIcon = () => <svg {...line}><circle cx="12" cy="8.2" r="3.9" /><path d="M4.8 20.2c.7-3.7 3.6-5.6 7.2-5.6s6.5 1.9 7.2 5.6" /></svg>;
export const CartIcon = () => <svg {...line}><path d="M5 8h14l-1 12.2H6zM8.7 8V6.7a3.3 3.3 0 0 1 6.6 0V8" /></svg>;
export const MenuIcon = () => <svg {...line} strokeWidth={2.1}><path d="M4 8h16M4 16h16" /></svg>;
export const PlayIcon = () => <svg {...line} fill="currentColor" stroke="none" width={20} height={20}><path d="M7 4.5v15l12-7.5z" /></svg>;
