/* eslint-disable react/prop-types */
import {
  CategoryRowActions,
  CategoryThumbnail,
  MegaMenuBadge,
  NavbarVisibilityBadge,
} from './categoryCells';

const CategoryMobileCard = ({
  name,
  image,
  relationshipContent,
  megaMenu,
  showInNavbar,
  onEdit,
  onDelete,
}) => (
  <article className="rounded-lg border border-border bg-surface p-3.5">
    <div className="flex items-start gap-3">
      <CategoryThumbnail src={image} alt={name} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate type-title-sm text-text-primary">{name}</h3>
            {relationshipContent && (
              <div className="mt-1">{relationshipContent}</div>
            )}
          </div>
          <CategoryRowActions name={name} onEdit={onEdit} onDelete={onDelete} />
        </div>
      </div>
    </div>

    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
      <div className="flex items-center gap-1.5">
        <span className="type-body-sm text-text-secondary">Mega Menu:</span>
        <MegaMenuBadge enabled={Boolean(megaMenu)} className="type-label-sm" />
      </div>
      <div className="flex items-center gap-1.5">
        <span className="type-body-sm text-text-secondary">Navbar:</span>
        <NavbarVisibilityBadge visible={Boolean(showInNavbar)} className="type-label-sm" />
      </div>
    </div>
  </article>
);

export default CategoryMobileCard;
