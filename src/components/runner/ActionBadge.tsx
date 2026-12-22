import { useEffect } from 'react';
import { useReducedMotion } from 'motion/react';
import { useAnimate } from 'motion/react-mini';

/** Red “!” on the corner of a button. It bounces every 3 seconds for as long as it is shown, and stays still for people who asked for less motion. */
export function ActionBadge() {
  const [scope, animate] = useAnimate<HTMLSpanElement>();
  const still = useReducedMotion();

  useEffect(() => {
    if (still) return;
    // One 3-second round: a high bounce, a low one, then rest until the next round.
    const bounce = animate(
      scope.current,
      { transform: ['translateY(0px)', 'translateY(-9px)', 'translateY(0px)', 'translateY(-4px)', 'translateY(0px)', 'translateY(0px)'] },
      { duration: 3, times: [0, 0.07, 0.14, 0.19, 0.24, 1], ease: ['easeOut', 'easeIn', 'easeOut', 'easeIn', 'linear'], repeat: Infinity },
    );
    return () => bounce.cancel();
  }, [animate, scope, still]);

  return <span ref={scope} className="ritmas-action-badge" aria-hidden="true">!</span>;
}
