import { useEffect, useRef } from 'react';

export function useHighlightScroll<T extends HTMLElement>(highlighted: boolean) {
    const ref = useRef<T>(null);

    useEffect(() => {
        if (highlighted && ref.current) {
            ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [highlighted]);

    return ref;
}
