import 'server-only';
import { localJournal } from './journal';
import { githubJournal } from './github-journal';
export function deletionJournal() {
    if (process.env.DELETION_JOURNAL_ADAPTER==='github') return githubJournal();
    return localJournal(); // The local adapter itself rejects production.
}
