// The three signs almost every page needs, with the shapes of lucide. From the package they cost 1.4 KB of script more.
type Mark = { size?: number; strokeWidth?: number; "aria-hidden"?: "true" };

const mark = (path: string) =>
  function Sign({ size = 24, strokeWidth = 2 }: Mark) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
  };

export const Plus = mark("M5 12h14M12 5v14");
export const Check = mark("M20 6 9 17l-5-5");
export const X = mark("M18 6 6 18M6 6l12 12");
