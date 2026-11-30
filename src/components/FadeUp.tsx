import type { ComponentPropsWithoutRef, CSSProperties, ElementType } from "react";

type FadeUpProps<T extends ElementType> = {
  /** Element to render, e.g. `"h1"` or `"article"`. Defaults to a `div`. */
  as?: T;
  /** Position in the page's entrance sequence: 0 appears first, 1 just after, … */
  i?: number;
} & Omit<ComponentPropsWithoutRef<T>, "as">;

/**
 * Fades its content in while sliding it up slightly. Pure CSS (see `.fade-up`
 * in `index.css`), so it starts with the first paint rather than waiting for
 * JavaScript, and is switched off for visitors who prefer reduced motion.
 */
const FadeUp = <T extends ElementType = "div">(props: FadeUpProps<T>) => {
  const { as, i = 0, className = "", style, ...rest } = props as FadeUpProps<"div">;
  const Tag: ElementType = as ?? "div";

  return (
    <Tag
      className={`fade-up ${className}`}
      style={{ "--fade-index": i, ...style } as CSSProperties}
      {...rest}
    />
  );
};

export default FadeUp;
