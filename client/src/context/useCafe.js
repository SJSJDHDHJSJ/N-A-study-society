import { useContext } from 'react';
import { CafeContext } from './cafeContextStore';

export function useCafe() {
    const context = useContext(CafeContext);
    if (!context) {
        throw new Error('useCafe must be used inside a CafeProvider');
    }
    return context;
}
