export async function showDeviceNotification(title, options = {}) {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
    if (Notification.permission !== 'granted') return false;

    try {
        if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            if (registration?.showNotification) {
                await registration.showNotification(title, options);
                return true;
            }
        }
        const notification = new Notification(title, options);
        notification.onclick = () => window.focus();
        return true;
    } catch {
        return false;
    }
}
