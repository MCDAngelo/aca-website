import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import Button from '../components/Button';
import {
  getFamilyMembers,
  getYears,
  getMediaItems,
  getRecommendations,
} from '../services/supabaseService';
import { runImport, formatImportSummary, ImportSummary } from '../services/recommendationImporter';
import {
  parseImportCsv,
  checkImportRows,
  ImportCheckResult,
  CheckedImportRow,
} from '../utils/recommendationImport';
import { lookupNewItems } from '../utils/importMatching';
import { MediaItem } from '../types';
import { handleError, showSuccess } from '../utils/errorHandler';

const HEADER_LINE = 'member,year,category,title,creator,pick,notes,link,kind';
const EXAMPLE_ROWS = [
  'Maria,2024,book,The Overstory,Richard Powers,main,Beautiful and sad,,',
  'Tom,2024,other,Sourdough Basics,,mention,Worth the effort,https://example.com/sourdough,Recipe',
];

const STATUS_LABELS: Record<CheckedImportRow['status'], string> = {
  ready: '✅ Ready',
  new_item: '🆕 New item',
  already_recommended: '↩︎ Already recommended',
  error: '❌ Error',
};

const AdminImportPage: React.FC = () => {
  const { user, familyMember, isAdmin, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [parseError, setParseError] = useState<string | null>(null);
  const [check, setCheck] = useState<ImportCheckResult | null>(null);
  const [matches, setMatches] = useState<Record<string, Partial<MediaItem> | null>>({});
  const [useMatch, setUseMatch] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [lookupsDone, setLookupsDone] = useState(false);
  const [importing, setImporting] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const runId = useRef(0);

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) {
      navigate('/login');
    } else if (!authLoading && user && familyMember && !isAdmin) {
      navigate('/');
    }
  }, [user, familyMember, isAdmin, authLoading, navigate]);

  if (authLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <p className="text-gray-600">Checking authentication...</p>
      </div>
    );
  }

  if (!user || !familyMember) return null;

  if (!isAdmin) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center bg-white rounded-lg shadow-md p-8">
          <h2 className="text-xl font-bold text-gray-800 mb-2">Access Denied</h2>
          <p className="text-gray-600 mb-4">You need administrator privileges to access this page.</p>
          <Button onClick={() => navigate('/')}>Go to Home</Button>
        </div>
      </div>
    );
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const run = ++runId.current;
    const isStale = () => run !== runId.current;
    setCheck(null);
    setMatches({});
    setUseMatch({});
    setSummary(null);
    setProgress(null);
    setLookupsDone(false);
    setParseError(null);
    if (!file) return;

    try {
      const text = await file.text();
      e.target.value = '';
      if (isStale()) return;
      const parsed = parseImportCsv(text);
      if (parsed.error) {
        setParseError(parsed.error);
        return;
      }
      const [members, years, items, existingRecommendations] = await Promise.all([
        getFamilyMembers(),
        getYears(),
        getMediaItems(),
        getRecommendations(),
      ]);
      if (isStale()) return;
      const result = checkImportRows(parsed.rows, {
        currentMemberId: familyMember.id,
        members,
        years,
        items,
        existingRecommendations,
      });
      setCheck(result);
      setProgress({ done: 0, total: result.newItems.length });
      const found = await lookupNewItems(result.newItems, (done, total) => {
        if (!isStale()) setProgress({ done, total });
      });
      if (isStale()) return;
      setMatches(found);
      setUseMatch(Object.fromEntries(Object.keys(found).map((k) => [k, true])));
      setLookupsDone(true);
    } catch (err) {
      if (isStale()) return;
      handleError(err, 'Could not read the import file');
    }
  };

  const handleImport = async () => {
    if (!check) return;
    setImporting(true);
    try {
      const result = await runImport(check, matches, useMatch);
      setSummary(result);
      showSuccess(formatImportSummary(result));
      queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      queryClient.invalidateQueries({ queryKey: ['media_items'] });
    } catch (err) {
      handleError(err, 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const renderMatch = (row: CheckedImportRow) => {
    if (row.status !== 'new_item' || !row.newItemKey) return null;
    const key = row.newItemKey;
    const planned = check?.newItems.find((p) => p.key === key);
    if (planned?.media_type === 'generic' || !lookupsDone) return null;
    const match = matches[key];
    if (!match) return <span className="text-sm text-gray-500">no match found</span>;
    return (
      <label className="flex items-center gap-2 text-sm text-library-brown">
        <input
          type="checkbox"
          checked={useMatch[key] !== false}
          onChange={(e) => setUseMatch((prev) => ({ ...prev, [key]: e.target.checked }))}
        />
        {match.cover_image && (
          <img src={match.cover_image} alt="" className="h-10 w-8 object-cover rounded" />
        )}
        <span>
          matched '{match.title}', {match.creator}, {match.release_year}
        </span>
      </label>
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-library-brown mb-6">Import Recommendations</h1>

      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 className="text-lg font-bold text-library-brown mb-2">CSV format</h2>
        <p className="text-sm text-gray-600 mb-2">
          The first row must be a header. Column order is free.
        </p>
        <pre className="bg-library-cream p-3 rounded text-xs overflow-x-auto">
          {[HEADER_LINE, ...EXAMPLE_ROWS].join('\n')}
        </pre>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={handleFile}
          disabled={importing}
          className="mt-4 block text-sm"
          aria-label="CSV file"
        />
        {parseError && <p className="mt-3 text-sm text-red-700">{parseError}</p>}
      </div>

      {check && (
        <div className="bg-white rounded-lg shadow-md p-6">
          {progress && !lookupsDone && (
            <div className="mb-4">
              <p className="text-sm text-gray-700 mb-1">
                Looking up details: {progress.done} of {progress.total}
              </p>
              <div className="h-2 bg-library-cream rounded">
                <div
                  className="h-2 bg-library-teal rounded"
                  style={{
                    width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full text-sm text-left">
              <thead>
                <tr className="border-b border-library-wood">
                  <th className="py-2 pr-4">Row</th>
                  <th className="py-2 pr-4">Member</th>
                  <th className="py-2 pr-4">Year</th>
                  <th className="py-2 pr-4">Title</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {check.rows.map((row) => (
                  <tr key={row.rowNumber} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-4">{row.rowNumber}</td>
                    <td className="py-2 pr-4">{row.member?.name}</td>
                    <td className="py-2 pr-4">{row.year?.academic_year}</td>
                    <td className="py-2 pr-4">{row.title}</td>
                    <td className="py-2 pr-4 whitespace-nowrap">{STATUS_LABELS[row.status]}</td>
                    <td className="py-2">
                      {row.error && <span className="text-red-700">{row.error}</span>}
                      {renderMatch(row)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex items-center gap-4">
            <Button onClick={handleImport} disabled={!lookupsDone || importing || !!summary}>
              {importing ? 'Importing...' : 'Import'}
            </Button>
            {summary && <p className="text-sm text-library-brown">{formatImportSummary(summary)}</p>}
          </div>
          {summary && summary.errors.length > 0 && (
            <ul className="mt-3 text-sm text-red-700 list-disc pl-5">
              {summary.errors.map((e) => (
                <li key={e.rowNumber}>
                  Row {e.rowNumber}: {e.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminImportPage;
