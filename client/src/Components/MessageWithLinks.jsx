import { renderMessageWithLinks } from '../utils/chatHelpers';

export default function MessageWithLinks({ text, onJoinInvite }) {
    return <>{renderMessageWithLinks(text, onJoinInvite)}</>;
}
