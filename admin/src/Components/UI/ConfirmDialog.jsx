/* eslint-disable react/prop-types */
import Modal from './Modal';
import Button from './Button';

const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm action',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={loading ? undefined : onClose}
    title={title}
    size="sm"
    closeOnBackdrop={!loading}
    footer={
      <>
        <Button variant="outline" onClick={onClose} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          variant={destructive ? 'destructive' : 'primary'}
          onClick={onConfirm}
          loading={loading}
        >
          {confirmLabel}
        </Button>
      </>
    }
  >
    {description && <p className="type-body-md text-text-secondary">{description}</p>}
  </Modal>
);

export default ConfirmDialog;
