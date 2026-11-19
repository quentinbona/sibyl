from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field


class Observation(BaseModel):
    id: str
    title: str
    category: Literal["Ocean", "Weather", "Cryosphere"]
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    observed_at: AwareDatetime
    source: Literal["SIBYL synthetic dataset"]
    detail: str


class Snapshot(BaseModel):
    type: Literal["snapshot"] = "snapshot"
    generated_at: AwareDatetime
    observations: list[Observation]
