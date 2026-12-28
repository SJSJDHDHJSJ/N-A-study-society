import { useEffect, useRef } from 'react';
import { PageFlip } from 'page-flip';
import './PageFlipOverlay.css';

export default function PageFlipOverlay({
    flipRequest, // { id, direction: 'next'|'prev', fromHtml, toHtml, fromBg, toBg, width, height }
    onDone,
}) {
    const hostRef = useRef(null);

    useEffect(() => {
        if (!flipRequest || !hostRef.current) return undefined;

        const host = hostRef.current;
        host.innerHTML = '';

        const width = Math.max(260, Math.round(flipRequest.width || host.clientWidth || 480));
        const height = Math.max(320, Math.round(flipRequest.height || host.clientHeight || 640));

        const book = document.createElement('div');
        book.className = 'pf-book-root';

        const makePage = (html, bg, isCover = false) => {
            const page = document.createElement('div');
            page.className = 'pf-page-item';
            if (isCover) page.setAttribute('data-density', 'hard');
            page.style.background = bg || '#fdf8ee';
            page.innerHTML = html || '';
            return page;
        };

        const isNext = flipRequest.direction === 'next';
        const firstPage = makePage(
            isNext ? flipRequest.fromHtml : flipRequest.toHtml,
            isNext ? flipRequest.fromBg : flipRequest.toBg,
            Boolean(isNext ? flipRequest.fromIsCover : flipRequest.toIsCover)
        );
        const secondPage = makePage(
            isNext ? flipRequest.toHtml : flipRequest.fromHtml,
            isNext ? flipRequest.toBg : flipRequest.fromBg,
            Boolean(isNext ? flipRequest.toIsCover : flipRequest.fromIsCover)
        );

        book.appendChild(firstPage);
        book.appendChild(secondPage);
        host.appendChild(book);

        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            onDone?.();
        };

        let pageFlip = null;
        try {
            pageFlip = new PageFlip(book, {
                width,
                height,
                size: 'fixed',
                showCover: true,
                usePortrait: true,
                drawShadow: true,
                maxShadowOpacity: 0.45,
                flippingTime: 700,
                mobileScrollSupport: false,
                useMouseEvents: true,
                clickEventForward: true,
                swipeDistance: 25,
            });

            pageFlip.loadFromHTML(book.querySelectorAll('.pf-page-item'));

            if (!isNext && typeof pageFlip.turnToPage === 'function') {
                pageFlip.turnToPage(1);
            }

            window.requestAnimationFrame(() => {
                try {
                    if (isNext) {
                        pageFlip.flipNext('top');
                    } else {
                        pageFlip.flipPrev('top');
                    }
                } catch {
                    finish();
                }
            });
        } catch {
            finish();
        }

        const timer = window.setTimeout(finish, 760);

        return () => {
            window.clearTimeout(timer);
            try {
                pageFlip?.destroy?.();
            } catch {
                // ignore destroy errors
            }
            host.innerHTML = '';
        };
    }, [flipRequest, onDone]);

    if (!flipRequest) return null;

    return <div ref={hostRef} className="pf-overlay-host" aria-hidden="true" />;
}
