import { useState } from 'react';
import { Code2, FileCheck, FileText, Image as ImageIcon, MoreHorizontal, Trash2 } from 'lucide-react';
import type { NoteFileExportType } from '@/lib/noteExportService';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SidebarNodeDropdownMenu, SidebarNodeMenu, type MenuEntry } from '@/components/layout/SidebarNodeMenu';
import { cn } from '@/lib/utils';

interface MemoTreeItemProps {
  date: string;
  isActive: boolean;
  onSelect: (date: string) => void;
  onExport: (date: string, type: NoteFileExportType) => void;
  onDelete: (date: string) => void;
}

/** 便签左侧目录树项：更多菜单 / 右键菜单 + 导出 + 删除二次确认，交互对齐笔记侧栏文件树 */
export function MemoTreeItem({ date, isActive, onSelect, onExport, onDelete }: MemoTreeItemProps) {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const menuItems: MenuEntry[] = [
    { key: 'export-md', label: '导出为Markdown', icon: FileCheck, onClick: () => onExport(date, 'markdown') },
    { key: 'export-html', label: '导出为Html', icon: Code2, onClick: () => onExport(date, 'html') },
    { key: 'export-pdf', label: '导出为PDF', icon: FileText, onClick: () => onExport(date, 'pdf') },
    { key: 'export-image', label: '导出为图片', icon: ImageIcon, onClick: () => onExport(date, 'image') },
    { key: 'sep-manage', type: 'separator' },
    {
      key: 'delete-memo',
      label: '删除便签',
      icon: Trash2,
      onClick: () => setIsDeleteDialogOpen(true),
      destructive: true
    }
  ];

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger>
          <div
            title={`${date}.md`}
            onClick={() => onSelect(date)}
            className={cn(
              'group flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
              isActive
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
            )}
          >
            <FileText className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate tabular-nums">{date}.md</span>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-sm opacity-0 outline-none group-hover:opacity-100 hover:bg-accent focus-visible:opacity-100 data-popup-open:opacity-100"
                title="更多操作"
                onClick={(event) => event.stopPropagation()}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <SidebarNodeDropdownMenu menuItems={menuItems} />
            </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <SidebarNodeMenu menuItems={menuItems} />
      </ContextMenu>
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-[360px]" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>确认删除</DialogTitle>
            <DialogDescription>{`确定要删除便签“${date}.md”吗？`}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setIsDeleteDialogOpen(false);
                onDelete(date);
              }}
            >
              确认删除
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
