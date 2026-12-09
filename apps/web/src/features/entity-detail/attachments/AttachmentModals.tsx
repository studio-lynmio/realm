import { Input, Modal, Select } from "antd";

export interface AttachmentPageOption {
  id: string;
  name: string;
  code: string;
}

export interface AttachmentModalsProps {
  isNewPageModalOpen: boolean;
  onCloseNewPageModal: () => void;
  newPageTitle: string;
  onChangeNewPageTitle: (title: string) => void;
  onConfirmCreateNewPage: () => void;
  isCreatingPage: boolean;

  isLinkPageModalOpen: boolean;
  onCloseLinkPageModal: () => void;
  selectedLinkDocId: string | null;
  onChangeSelectedLinkDocId: (id: string | null) => void;
  onConfirmLinkPage: () => void;
  isLinkingPage: boolean;
  isLoadingPages: boolean;
  availablePages: AttachmentPageOption[];
}

export function AttachmentModals({
  isNewPageModalOpen,
  onCloseNewPageModal,
  newPageTitle,
  onChangeNewPageTitle,
  onConfirmCreateNewPage,
  isCreatingPage,
  isLinkPageModalOpen,
  onCloseLinkPageModal,
  selectedLinkDocId,
  onChangeSelectedLinkDocId,
  onConfirmLinkPage,
  isLinkingPage,
  isLoadingPages,
  availablePages,
}: AttachmentModalsProps) {
  return (
    <>
      <Modal
        title="New Page"
        open={isNewPageModalOpen}
        onOk={onConfirmCreateNewPage}
        onCancel={onCloseNewPageModal}
        confirmLoading={isCreatingPage}
        okText="Create & Open"
        destroyOnHidden
      >
        <div style={{ marginTop: 12 }}>
          <Input
            placeholder="Page title"
            value={newPageTitle}
            onChange={(e) => onChangeNewPageTitle(e.target.value)}
            onPressEnter={onConfirmCreateNewPage}
            autoFocus
          />
        </div>
      </Modal>

      <Modal
        title="Link Page"
        open={isLinkPageModalOpen}
        onOk={onConfirmLinkPage}
        onCancel={onCloseLinkPageModal}
        confirmLoading={isLinkingPage}
        okText="Link Page"
        okButtonProps={{ disabled: !selectedLinkDocId }}
        destroyOnHidden
      >
        <div style={{ marginTop: 12 }}>
          <Select
            showSearch
            style={{ width: "100%" }}
            placeholder="Select a Page to link..."
            loading={isLoadingPages}
            value={selectedLinkDocId}
            onChange={(val) => onChangeSelectedLinkDocId(val)}
            filterOption={(input, option) =>
              (option?.label ?? "").toLowerCase().includes(input.toLowerCase())
            }
            options={availablePages.map((p) => ({
              value: p.id,
              label: `${p.name} (${p.code})`,
            }))}
          />
        </div>
      </Modal>
    </>
  );
}
