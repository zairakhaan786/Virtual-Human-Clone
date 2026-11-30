"""Fashion preferences and wardrobe items."""
import uuid

from app.db.base import JSONType
from sqlalchemy import DateTime, Float, ForeignKey, String, Text, func

from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class FashionPreference(Base):
    """One row per user - their style DNA."""
    __tablename__ = "fashion_preferences"

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
    )
    favorite_colors: Mapped[list | None] = mapped_column(JSONType, default=list)
    disliked_colors: Mapped[list | None] = mapped_column(JSONType, default=list)
    brands: Mapped[list | None] = mapped_column(JSONType, default=list)
    preferred_fabrics: Mapped[list | None] = mapped_column(JSONType, default=list)
    avoid_fabrics: Mapped[list | None] = mapped_column(JSONType, default=list)
    style_vibes: Mapped[list | None] = mapped_column(JSONType, default=list)  # minimal|streetwear|classic...
    top_size: Mapped[str | None] = mapped_column(String(10))
    bottom_size: Mapped[str | None] = mapped_column(String(10))
    shoe_size_eu: Mapped[float | None] = mapped_column(Float)
    budget_tier: Mapped[str | None] = mapped_column(String(20))  # budget|mid|premium|luxury
    occasions: Mapped[list | None] = mapped_column(JSONType, default=list)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class WardrobeItem(Base):
    __tablename__ = "wardrobe_items"

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(50))  # tshirt|shirt|jeans|jacket|shoes|...
    brand: Mapped[str | None] = mapped_column(String(100))
    size: Mapped[str | None] = mapped_column(String(20))
    color: Mapped[str | None] = mapped_column(String(50))
    fabric: Mapped[str | None] = mapped_column(String(80))
    fit_rating: Mapped[int | None] = mapped_column()  # 1-5 how well it fits
    is_favorite: Mapped[bool] = mapped_column(default=False)
    purchase_url: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now())
