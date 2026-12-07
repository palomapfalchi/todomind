import { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';

interface UseMobileBackNavigationOptions {
  /** Verdadeiro sempre que existir uma tela anterior, modal ou overlay para voltar */
  canGoBack: boolean;
  /** Desabilita o gesto de swipe durante drag-and-drop */
  swipeDisabled?: boolean;
  /** Executa 1 passo de retorno e devolve true se ainda restar outra camada aberta */
  onGoBack: () => boolean;
}

const SWIPE_THRESHOLD_PX = 76;

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], .drag-handle-task, .drag-handle-micro, .drag-handle-xs, [data-no-swipe="true"]'
    )
  );
}

export function useMobileBackNavigation({
  canGoBack,
  swipeDisabled = false,
  onGoBack,
}: UseMobileBackNavigationOptions): { swipeProgress: number } {
  const [swipeProgress, setSwipeProgress] = useState(0);

  const canGoBackRef = useRef(canGoBack);
  canGoBackRef.current = canGoBack;

  const swipeDisabledRef = useRef(swipeDisabled);
  swipeDisabledRef.current = swipeDisabled;

  const onGoBackRef = useRef(onGoBack);
  onGoBackRef.current = onGoBack;

  const guardPushedRef = useRef(false);

  // 1) Gesto nativo de voltar do Android / botão voltar do navegador (History API)
  useEffect(() => {
    if (canGoBack && !guardPushedRef.current) {
      window.history.pushState(
        { ...(window.history.state ?? {}), todomindBackGuard: true },
        ''
      );
      guardPushedRef.current = true;
    }
  }, [canGoBack]);

  useEffect(() => {
    const handlePopState = () => {
      guardPushedRef.current = false;
      if (!canGoBackRef.current) return;

      const stillHasLayers = onGoBackRef.current();
      if (stillHasLayers) {
        window.history.pushState(
          { ...(window.history.state ?? {}), todomindBackGuard: true },
          ''
        );
        guardPushedRef.current = true;
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // 2) Gesto de deslizar da esquerda para a direita na tela (touch swipe-back)
  useEffect(() => {
    let tracking = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let lastDy = 0;
    let lockedHorizontal = false;

    const reset = () => {
      tracking = false;
      lockedHorizontal = false;
      lastDx = 0;
      lastDy = 0;
      setSwipeProgress(0);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (
        !canGoBackRef.current ||
        swipeDisabledRef.current ||
        e.touches.length !== 1 ||
        isInteractiveTarget(e.target)
      ) {
        return;
      }

      const touch = e.touches[0];
      // Aceita início no lado esquerdo da tela (evita conflito com scroll/toques à direita)
      const maxStartX = Math.min(140, window.innerWidth * 0.42);
      if (touch.clientX > maxStartX) return;

      tracking = true;
      startX = touch.clientX;
      startY = touch.clientY;
      lastDx = 0;
      lastDy = 0;
      lockedHorizontal = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      if (swipeDisabledRef.current) {
        reset();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      lastDx = dx;
      lastDy = dy;

      // Cancela se o usuário estiver rolando verticalmente ou deslizando para a esquerda
      if (!lockedHorizontal) {
        if (Math.abs(dy) > 26 && Math.abs(dy) > Math.abs(dx)) {
          reset();
          return;
        }
        if (dx < -10) {
          reset();
          return;
        }
        if (dx > 16 && dx > Math.abs(dy) * 1.5) {
          lockedHorizontal = true;
        }
      }

      if (lockedHorizontal) {
        const progress = Math.max(0, Math.min(1, dx / SWIPE_THRESHOLD_PX));
        setSwipeProgress(progress);
      }
    };

    const handleTouchEnd = () => {
      if (!tracking) return;
      const shouldGoBack =
        lockedHorizontal &&
        lastDx >= SWIPE_THRESHOLD_PX &&
        lastDx > Math.abs(lastDy) * 1.4;

      reset();

      if (shouldGoBack && canGoBackRef.current) {
        triggerHaptic('check');
        onGoBackRef.current();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, []);

  return { swipeProgress };
}
