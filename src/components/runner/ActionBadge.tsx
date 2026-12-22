import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { useAnimate } from 'motion/react-mini';

/**
 * Red “!” on the corner of a button. It bounces every 3 seconds while `show` is on; when that ends it
 * shrinks to one pixel and only then goes away. People who asked for less motion get neither.
 */
export function ActionBadge({ show }: { show: boolean }) {
  const [present, setPresent] = useState(show);
  if (show && !present) setPresent(true);
  return present ? <Badge show={show} onGone={() => setPresent(false)} /> : null;
}

function Badge({ show, onGone }: { show: boolean; onGone: () => void }) {
  const [scope, animate] = useAnimate<HTMLSpanElement>();
  const still = useReducedMotion();

  useEffect(() => {
    if (still || !show) return;
    // One 3-second round: a high bounce, a low one, then rest until the next round.
    const bounce = animate(
      scope.current,
      { transform: ['translateY(0px)', 'translateY(-9px)', 'translateY(0px)', 'translateY(-4px)', 'translateY(0px)', 'translateY(0px)'] },
      { duration: 3, times: [0, 0.07, 0.14, 0.19, 0.24, 1], ease: ['easeOut', 'easeIn', 'easeOut', 'easeIn', 'linear'], repeat: Infinity },
    );
    return () => bounce.cancel();
  }, [animate, scope, still, show]);

  useEffect(() => {
    if (show) return;
    let cancelled = false;
    const gone = () => !cancelled && onGone();
    if (still) {
      gone();
      return;
    }
    const onePixel = 1 / scope.current.offsetWidth;
    const shrink = animate(scope.current, { transform: ['scale(1)', 'scale(1.25)', `scale(${onePixel})`] }, { duration: 0.9, times: [0, 0.25, 1], ease: ['easeOut', 'easeInOut'] });
    void shrink.then(gone);
    return () => {
      cancelled = true;
      shrink.cancel();
    };
    // Only the end of `show` starts the shrinking, not a new onGone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  return <span ref={scope} className="ritmas-action-badge" aria-hidden="true">!</span>;
}
