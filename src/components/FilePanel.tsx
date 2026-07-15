import { useRef, useCallback, useState } from 'react';
import { useStore } from '../store/useStore';
import { PDFFile } from '../types';
import { getPageCount } from '../services/pdf';
import { FileText, FolderOpen, Folder, Plus, Trash2, Pencil, Upload, MoveUp, ChevronRight, ChevronDown, FolderPlus } from 'lucide-react';

function formatDate(ts: number) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

type UploadPhase = 'idle' | 'reading' | 'parsing' | 'saving' | 'error';

export default function FilePanel() {
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    files, folders, currentFileId, selectFile, deleteFile, addFile,
    addFolder, deleteFolder, renameFile, moveFile,
  } = useStore();

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>('idle');
  const [uploadFileInfo, setUploadFileInfo] = useState<{ name: string; size: number } | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [uploadTargetFolder, setUploadTargetFolder] = useState<string | null>(null);

  const filesInRoot = files.filter(f => !f.folderId);
  const filesInFolder = (folderId: string) => files.filter(f => f.folderId === folderId);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') { setUploadError('请选择 PDF 文件'); return; }
    if (file.size > 100 * 1024 * 1024) { setUploadError('文件超过 100MB 限制'); return; }

    setUploadError(null);
    setUploadFileInfo({ name: file.name, size: file.size });
    setUploadPhase('reading');

    try {
      setUploadPhase('reading');
      const originalBuffer = await file.arrayBuffer();
      setUploadPhase('parsing');
      const pageCount = await getPageCount(originalBuffer.slice(0));
      setUploadPhase('saving');
      const pdfFile: PDFFile = {
        id: crypto.randomUUID(), name: file.name, data: originalBuffer,
        size: file.size, pageCount, addedAt: Date.now(),
        folderId: uploadTargetFolder || undefined,
      };
      await addFile(pdfFile);
      setUploadPhase('idle');
      setUploadFileInfo(null);
    } catch (err: any) {
      setUploadError('上传失败: ' + (err.message || '未知错误'));
      setUploadPhase('error');
    }
    if (inputRef.current) inputRef.current.value = '';
  }, [addFile, uploadTargetFolder]);

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    await addFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewFolder(false);
  };

  const handleRename = async (id: string) => {
    if (renameText.trim()) await renameFile(id, renameText.trim());
    setRenameId(null);
  };

  const toggleFolder = (id: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const isUploading = uploadPhase !== 'idle' && uploadPhase !== 'error';
  const uploadLabels: Record<UploadPhase, { text: string; progress: string }> = {
    idle: { text: '', progress: '0%' }, reading: { text: '读取文件...', progress: '30%' },
    parsing: { text: '解析 PDF...', progress: '60%' }, saving: { text: '保存中...', progress: '90%' },
    error: { text: '失败', progress: '0%' },
  };

  const renderFileItem = (f: PDFFile) => {
    const isActive = currentFileId === f.id;
    return (
      <div key={f.id}
        onClick={() => selectFile(f.id)}
        className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg cursor-pointer transition-all group border ${
          isActive
            ? 'bg-indigo-500/10 border-indigo-500/30'
            : 'border-transparent hover:bg-zinc-800/60'
        }`}
      >
        {/* Active indicator */}
        {isActive && <div className="absolute left-0 top-1 bottom-1 w-0.5 rounded-full bg-indigo-400" />}

        <div className={`w-8 h-10 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
          isActive ? 'bg-indigo-500/20' : 'bg-zinc-800'
        }`}>
          <FileText size={16} className={isActive ? 'text-indigo-400' : 'text-zinc-500'} />
        </div>
        <div className="flex-1 min-w-0">
          {renameId === f.id ? (
            <input
              value={renameText}
              onChange={e => setRenameText(e.target.value)}
              onBlur={() => handleRename(f.id)}
              onKeyDown={e => e.key === 'Enter' && handleRename(f.id)}
              className="w-full text-xs bg-zinc-800 rounded-lg px-2 py-1 text-zinc-100 outline-none border border-indigo-500"
              autoFocus
              onClick={e => e.stopPropagation()}
            />
          ) : (
            <div className="flex items-center gap-1">
              <p className="text-xs truncate font-medium text-zinc-200 flex-1"
                onDoubleClick={(e) => { e.stopPropagation(); setRenameId(f.id); setRenameText(f.name); }}
                title="双击改名">
                {f.name}
              </p>
              <button
                onClick={e => { e.stopPropagation(); setRenameId(f.id); setRenameText(f.name); }}
                className="text-zinc-600 hover:text-zinc-300 opacity-0 group-hover:opacity-100 transition-all"
                title="重命名"
              >
                <Pencil size={11} />
              </button>
            </div>
          )}
          <p className="text-xs text-zinc-500 mt-0.5">
            {f.pageCount} 页 · {formatSize(f.size)} · {formatDate(f.addedAt)}
          </p>
        </div>

        {/* Move to folder */}
        {folders.length > 0 && !f.folderId && (
          <select
            value=""
            onChange={e => { if (e.target.value) moveFile(f.id, e.target.value); }}
            className="text-xs bg-zinc-800 text-zinc-400 border border-zinc-700 rounded-md opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
            onClick={e => e.stopPropagation()}
          >
            <option value="">📁</option>
            {folders.map(fo => <option key={fo.id} value={fo.id}>{fo.name}</option>)}
          </select>
        )}
        {f.folderId && (
          <button
            onClick={e => { e.stopPropagation(); moveFile(f.id, undefined); }}
            className="text-zinc-600 hover:text-zinc-300 opacity-0 group-hover:opacity-100 transition-all"
            title="移出文件夹"
          >
            <MoveUp size={14} />
          </button>
        )}
        <button
          onClick={e => { e.stopPropagation(); if (confirm('删除此文件？')) deleteFile(f.id); }}
          className="text-zinc-600 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
        >
          <Trash2 size={13} />
        </button>
      </div>
    );
  };

  return (
    <div className="h-full bg-zinc-950 flex flex-col overflow-hidden border-r border-zinc-800 relative">
      {/* Header */}
      <div className="p-3 border-b border-zinc-800">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-sm font-bold text-zinc-100">文件</h1>
          <span className="text-xs text-zinc-500 bg-zinc-800 px-2 py-0.5 rounded-full">
            {files.length}
          </span>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => inputRef.current?.click()}
            disabled={isUploading}
            className="flex-[2] flex items-center justify-center gap-1.5 text-xs bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 disabled:from-zinc-700 disabled:to-zinc-700 disabled:cursor-not-allowed text-white py-2 rounded-xl transition-all shadow-lg shadow-indigo-500/20 font-medium"
          >
            {isUploading ? (
              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Plus size={15} />
            )}
            {isUploading ? '上传中...' : uploadTargetFolder ? '上传到此' : '添加文件'}
          </button>
          <button
            onClick={() => setShowNewFolder(!showNewFolder)}
            className="flex items-center justify-center px-3 py-2 border border-zinc-700 text-zinc-400 rounded-xl hover:bg-zinc-800 hover:text-zinc-200 transition-colors"
            title="新建文件夹"
          >
            <FolderPlus size={16} />
          </button>
          <input ref={inputRef} type="file" accept=".pdf" className="hidden" onChange={handleUpload} disabled={isUploading} />
        </div>
        {showNewFolder && (
          <div className="flex gap-1.5 mt-2 animate-fade-in">
            <input
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreateFolder()}
              placeholder="文件夹名称"
              className="flex-1 text-xs bg-zinc-800 rounded-lg px-3 py-1.5 outline-none border border-zinc-700 focus:border-indigo-500 text-zinc-200 placeholder-zinc-500"
              autoFocus
            />
            <button onClick={handleCreateFolder} className="text-xs bg-indigo-500 hover:bg-indigo-600 text-white px-3 rounded-lg transition-colors font-medium">确定</button>
          </div>
        )}
      </div>

      {/* Upload progress */}
      {isUploading && uploadFileInfo && (
        <div className="mx-3 mt-2 p-2.5 bg-zinc-800/50 rounded-xl border border-zinc-700/50 animate-fade-in">
          <div className="flex items-center gap-2 mb-1.5">
            <div className="w-7 h-9 bg-zinc-700 rounded-lg flex items-center justify-center">
              <FileText size={14} className="text-zinc-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-zinc-300 truncate">{uploadFileInfo.name}</p>
            </div>
          </div>
          <div className="text-xs text-zinc-500 mb-1.5">{uploadLabels[uploadPhase].text}</div>
          <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-indigo-500 to-indigo-400 rounded-full transition-all duration-500 ease-out"
              style={{ width: uploadLabels[uploadPhase].progress }} />
          </div>
        </div>
      )}

      {uploadError && (
        <div className="mx-3 mt-2 p-2.5 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-400 animate-fade-in">❌ {uploadError}</div>
      )}

      {/* File list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {/* Folders */}
        {folders.map(fo => {
          const foFiles = filesInFolder(fo.id);
          const isExpanded = expandedFolders.has(fo.id);
          const isTarget = uploadTargetFolder === fo.id;
          return (
            <div key={fo.id}>
              <div
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg group cursor-pointer transition-colors ${
                  isTarget ? 'bg-indigo-500/10 border border-indigo-500/20' : 'hover:bg-zinc-800/50'
                }`}
              >
                <span onClick={() => toggleFolder(fo.id)} className="text-zinc-500 mr-0.5">
                  {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
                <span onClick={() => { setUploadTargetFolder(isTarget ? null : fo.id); toggleFolder(fo.id); }} className="cursor-pointer">
                  {isTarget ? <FolderOpen size={16} className="text-indigo-400" /> : isExpanded ? <FolderOpen size={16} className="text-zinc-500" /> : <Folder size={16} className="text-zinc-500" />}
                </span>
                <span onClick={() => toggleFolder(fo.id)} className="text-xs flex-1 truncate cursor-pointer text-zinc-300 hover:text-zinc-100 transition-colors">{fo.name}</span>
                <span className="text-xs text-zinc-600">{foFiles.length}</span>
                <button
                  onClick={e => { e.stopPropagation(); if (confirm('删除文件夹？文件将移回根目录')) deleteFolder(fo.id); }}
                  className="text-zinc-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all ml-1"
                >
                  <Trash2 size={12} />
                </button>
              </div>
              {isExpanded && (
                <div className="ml-3.5 pl-3 border-l border-zinc-800 space-y-0.5 mt-0.5">
                  {foFiles.length === 0 && <p className="text-xs text-zinc-600 text-center py-2">空文件夹</p>}
                  {foFiles.map(renderFileItem)}
                </div>
              )}
            </div>
          );
        })}

        {/* Root files */}
        {filesInRoot.length === 0 && folders.length === 0 && !isUploading && (
          <div className="text-center text-zinc-500 text-xs mt-12 space-y-1">
            <Upload size={24} className="mx-auto mb-2 opacity-30" />
            <p>暂无文件</p>
            <p>点击上方按钮添加 PDF</p>
          </div>
        )}
        {filesInRoot.map(renderFileItem)}
      </div>
    </div>
  );
}
