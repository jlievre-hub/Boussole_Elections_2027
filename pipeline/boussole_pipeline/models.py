"""Canonical domain models (Pydantic v2 with pure-stdlib fallback) for Boussole 2027."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any, Dict, List, Literal, Optional, Union

try:
    from pydantic import BaseModel, ConfigDict, Field

    PYDANTIC_AVAILABLE = True
except ImportError:  # pragma: no cover - pure stdlib fallback on minimal Python envs
    BaseModel = object  # type: ignore[assignment,misc]
    ConfigDict = None  # type: ignore[assignment]
    Field = None  # type: ignore[assignment]
    PYDANTIC_AVAILABLE = False


REQUIRED_AXES: tuple[str, ...] = (
    "services",
    "ecologie",
    "fiscalite",
    "economie",
    "europe",
    "institutions",
)


class AxisId(str, Enum):
    """Six canonical policy axes of the Boussole 2027 compass."""

    SERVICES = "services"
    ECOLOGIE = "ecologie"
    FISCALITE = "fiscalite"
    ECONOMIE = "economie"
    EUROPE = "europe"
    INSTITUTIONS = "institutions"


class StanceStatus(str, Enum):
    """Editorial classification of a candidate's stance on a dilemma."""

    POSITIONED = "positioned"
    COMPROMISE = "compromise"
    SILENT = "silent"
    PENDING_PROGRAM = "pending_program"
    DIVIDED = "divided"


class ConsistencyStatus(str, Enum):
    """Comparison status between campaign promises and parliamentary/public record."""

    ALIGNED = "aligned"
    NUANCED = "nuanced"
    GAP_DETECTED = "gap_detected"
    NO_PARLIAMENTARY_RECORD = "no_parliamentary_record"


class SourceType(str, Enum):
    """Allowed documentary provenance categories for sourced claims."""

    PROGRAM = "program"
    VOTE = "vote"
    INTERVIEW = "interview"
    BILL = "bill"
    OFFICIAL_RESPONSE = "official_response"


class CandidacyStatus(str, Enum):
    """Lifecycle stage of a candidate or pilot sample profile in 2027."""

    PILOT_SAMPLE = "pilot_sample"
    POTENTIAL = "potential"
    DECLARED = "declared"
    PRIMARY = "primary"
    SPONSORED_500 = "sponsored_500"
    OFFICIAL = "official"
    WITHDRAWN = "withdrawn"


class Chamber(str, Enum):
    """Parliamentary chamber for recorded roll-call votes."""

    ASSEMBLEE_NATIONALE = "assemblee_nationale"
    SENAT = "senat"
    PARLEMENT_EUROPEEN = "parlement_europeen"


class VoteValue(str, Enum):
    """Normalized roll-call vote value."""

    FOR = "for"
    AGAINST = "against"
    ABSTAIN = "abstain"
    NON_VOTING = "non_voting"
    ABSENT = "absent"


class VoteAttribution(str, Enum):
    """Whether a vote reflects a personal ballot, group majority, or government bill."""

    PERSONAL = "personal"
    GROUP_MAJORITY = "group_majority"
    GOVERNMENT_SPONSORED = "government_sponsored"


class ShiftType(str, Enum):
    """Classification of a chronological revision on a candidate's position."""

    INITIAL = "initial"
    CLARIFICATION = "clarification"
    NUANCE = "nuance"
    REVERSAL = "reversal"


class ConfidenceLevel(str, Enum):
    """Editorial confidence level in the sourced position."""

    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class MeasureStatus(str, Enum):
    """Lifecycle status of an individual program measure."""

    ACTIVE = "active"
    UPDATED = "updated"
    DROPPED = "dropped"


if PYDANTIC_AVAILABLE:

    class _ContractModel(BaseModel):
        """Base Pydantic v2 model configured to preserve contract field names."""

        model_config = ConfigDict(extra="ignore", use_enum_values=True)

    class ParliamentaryGroups(_ContractModel):
        """Optional parliamentary group identifiers across French and EU chambers."""

        an: Optional[str] = None
        senat: Optional[str] = None
        ep: Optional[str] = None

    class PoliticalParty(_ContractModel):
        """Canonical French political party or coalition entry."""

        id: str
        name: str
        acronym: str
        colorHex: str
        officialUrl: Optional[str] = None
        parliamentaryGroups: Optional[ParliamentaryGroups] = None
        coalitionIds: Optional[List[str]] = None

    class VoteRecord(_ContractModel):
        """Structured parliamentary roll-call vote provenance."""

        chamber: Chamber
        scrutinRef: str
        voteValue: VoteValue
        attribution: VoteAttribution

    class SourcedClaim(_ContractModel):
        """Individual verbatim-quoted claim backed by deterministic source metadata."""

        summary: str
        quote: str
        sourceTitle: str
        sourceType: SourceType
        sourceDate: str
        sourceUrl: Optional[str] = None
        archiveUrl: Optional[str] = None
        voteRecord: Optional[VoteRecord] = None

    class PositionRevision(_ContractModel):
        """Dated change in a candidate's stated position over the campaign."""

        date: str
        optionId: Optional[str] = None
        summary: str
        sourceTitle: str
        sourceUrl: Optional[str] = None
        shiftType: ShiftType

    class CandidatePosition(_ContractModel):
        """Canonical v2 position of a candidate on a single dilemma."""

        dilemmaId: str
        stanceStatus: StanceStatus
        primaryOptionId: Optional[str] = None
        optionScores: Dict[str, Union[int, float]] = Field(default_factory=dict)
        promises: List[SourcedClaim] = Field(default_factory=list)
        practices: List[SourcedClaim] = Field(default_factory=list)
        absenceNote: Optional[str] = None
        consistency: ConsistencyStatus
        confidence: ConfidenceLevel
        lastVerifiedAt: str
        timeline: Optional[List[PositionRevision]] = None

    class ProgramMeasure(_ContractModel):
        """Concrete campaign program proposal linked to an axis and dilemmas."""

        id: str
        candidateId: str
        partyId: Optional[str] = None
        axisId: AxisId
        subTheme: str
        title: str
        summary: str
        costEstimate: Optional[str] = None
        costSource: Optional[str] = None
        linkedDilemmaIds: List[str] = Field(default_factory=list)
        sourceTitle: str
        sourceUrl: Optional[str] = None
        archiveUrl: Optional[str] = None
        status: MeasureStatus

    class RightOfReply(_ContractModel):
        """Published right-of-reply statement submitted by a campaign team."""

        date: str
        author: str
        dilemmaId: Optional[str] = None
        text: str
        sourceUrl: Optional[str] = None

    class ExternalIds(_ContractModel):
        """Open-data registry identifiers for cross-referencing public records."""

        assembleeId: Optional[str] = None
        senatId: Optional[str] = None
        europarlId: Optional[str] = None
        hatvpId: Optional[str] = None

    class CoverageStats(_ContractModel):
        """Summary counts describing how thoroughly a candidate has been sourced."""

        positionedCount: int
        totalDilemmas: int
        withParliamentaryRecord: int
        gapDetectedCount: int

    class CandidateIndexEntry(_ContractModel):
        """Lightweight candidate profile stored in `core.json` for fast routing."""

        id: str
        slug: str
        name: str
        shortName: str
        partyId: str
        supportingPartyIds: Optional[List[str]] = None
        candidacyStatus: CandidacyStatus
        statusLabel: str
        endorsementsCount: Optional[int] = None
        endorsementsUpdatedAt: Optional[str] = None
        tagline: str
        externalIds: Optional[ExternalIds] = None
        officialProgramUrl: Optional[str] = None
        axes: Dict[AxisId, Optional[Union[int, float]]]
        coverageStats: CoverageStats
        lastVerifiedAt: str
        rightOfReply: Optional[List[RightOfReply]] = None

    class Axis(_ContractModel):
        """Policy axis definition with bipolar labels and CSS theme token."""

        id: AxisId
        label: str
        shortLabel: str
        emoji: str
        colorVar: str
        description: str
        leftPole: str
        rightPole: str

    class DilemmaOption(_ContractModel):
        """Single answer option within a dilemma with weights across all 6 axes."""

        id: str
        label: str
        axisWeights: Dict[AxisId, Union[int, float]]

    class Dilemma(_ContractModel):
        """Policy dilemma card presented to the user during the quiz."""

        id: str
        axisId: AxisId
        secondaryAxisId: Optional[AxisId] = None
        themeLabel: str
        title: str
        context: str
        framingAngle: Literal[
            "budget", "territoire", "quotidien", "fiscal", "reglementation", "long-terme"
        ]
        options: List[DilemmaOption]

    class CoreDataset(_ContractModel):
        """Tier-1 core dataset loaded eagerly by the frontend."""

        schemaVersion: Literal["2"] = "2"
        version: str
        generatedAt: str
        periodAnalyzed: str
        disclaimer: str
        axes: List[Axis]
        dilemmas: List[Dilemma]
        parties: List[PoliticalParty]
        candidates: List[CandidateIndexEntry]

    class ScoringMatrixEntry(_ContractModel):
        """Compact per-(candidate, dilemma) scoring slice used in Tier-1 ranking."""

        stanceStatus: StanceStatus
        primaryOptionId: Optional[str] = None
        optionScores: Dict[str, Union[int, float]] = Field(default_factory=dict)
        consistency: ConsistencyStatus
        confidence: ConfidenceLevel

    class ScoringMatrix(_ContractModel):
        """Tier-1 matrix containing only the scores needed to rank all candidates."""

        schemaVersion: Literal["2"] = "2"
        version: str
        entries: Dict[str, Dict[str, ScoringMatrixEntry]]

    class SplitManifest(_ContractModel):
        """Manifest file indexing the split dataset version and candidate directories."""

        schemaVersion: Literal["2"] = "2"
        datasetVersion: str
        generatedAt: str
        periodAnalyzed: str
        candidateIds: List[str]

    class ExtractedClaimDraft(_ContractModel):
        """Grounded claim emitted by the LLM referencing a specific SourceChunk ID.

        Note that source metadata (title, date, type, URL, voteRecord) is NOT
        trusted from the LLM and is injected deterministically by `verify.py`.
        """

        chunkId: str
        quote: str
        summary: str

    class LLMExtractionResponse(_ContractModel):
        """Strict structured output schema enforced on Gemini extraction calls.

        `optionScores` and `consistency` are deliberately excluded so the LLM
        never fabricates numerical weights or `gap_detected` judgments.
        """

        stanceStatus: StanceStatus
        suggestedPrimaryOptionId: Optional[str] = None
        promises: List[ExtractedClaimDraft] = Field(default_factory=list)
        practices: List[ExtractedClaimDraft] = Field(default_factory=list)
        absenceNote: Optional[str] = None

    class ReviewDraft(_ContractModel):
        """Human-review draft saved by `extract.py` before editorial sign-off."""

        approved: bool = False
        promptVersion: str
        candidateId: str
        dilemmaId: str
        stanceStatus: StanceStatus
        suggestedPrimaryOptionId: Optional[str] = None
        promises: List[Dict[str, Any]] = Field(default_factory=list)
        practices: List[Dict[str, Any]] = Field(default_factory=list)
        absenceNote: Optional[str] = None
        sourceChunkIds: List[str] = Field(default_factory=list)
        verificationPassed: Optional[bool] = None
        verificationErrors: List[str] = Field(default_factory=list)
        verificationWarnings: List[str] = Field(default_factory=list)

else:

    class _StdlibModel:
        """Minimal dataclass mixin matching Pydantic v2 `model_dump()` ergonomics."""

        def model_dump(self) -> Dict[str, Any]:
            """Convert this model recursively into plain JSON-serializable dicts."""
            return _normalize_enums(asdict(self))

    def _normalize_enums(value: Any) -> Any:
        """Convert Enum instances recursively to their scalar values."""
        if isinstance(value, Enum):
            return value.value
        if isinstance(value, dict):
            return {k: _normalize_enums(v) for k, v in value.items()}
        if isinstance(value, list):
            return [_normalize_enums(item) for item in value]
        return value

    @dataclass
    class ParliamentaryGroups(_StdlibModel):
        """Optional parliamentary group identifiers across French and EU chambers."""

        an: Optional[str] = None
        senat: Optional[str] = None
        ep: Optional[str] = None

    @dataclass
    class PoliticalParty(_StdlibModel):
        """Canonical French political party or coalition entry."""

        id: str
        name: str
        acronym: str
        colorHex: str
        officialUrl: Optional[str] = None
        parliamentaryGroups: Optional[Dict[str, Optional[str]]] = None
        coalitionIds: Optional[List[str]] = None

    @dataclass
    class VoteRecord(_StdlibModel):
        """Structured parliamentary roll-call vote provenance."""

        chamber: str
        scrutinRef: str
        voteValue: str
        attribution: str

    @dataclass
    class SourcedClaim(_StdlibModel):
        """Individual verbatim-quoted claim backed by deterministic source metadata."""

        summary: str
        quote: str
        sourceTitle: str
        sourceType: str
        sourceDate: str
        sourceUrl: Optional[str] = None
        archiveUrl: Optional[str] = None
        voteRecord: Optional[VoteRecord] = None

    @dataclass
    class PositionRevision(_StdlibModel):
        """Dated change in a candidate's stated position over the campaign."""

        date: str
        optionId: Optional[str]
        summary: str
        sourceTitle: str
        shiftType: str
        sourceUrl: Optional[str] = None

    @dataclass
    class CandidatePosition(_StdlibModel):
        """Canonical v2 position of a candidate on a single dilemma."""

        dilemmaId: str
        stanceStatus: str
        primaryOptionId: Optional[str]
        optionScores: Dict[str, Union[int, float]] = field(default_factory=dict)
        promises: List[SourcedClaim] = field(default_factory=list)
        practices: List[SourcedClaim] = field(default_factory=list)
        absenceNote: Optional[str] = None
        consistency: str = ConsistencyStatus.NO_PARLIAMENTARY_RECORD.value
        confidence: str = ConfidenceLevel.MEDIUM.value
        lastVerifiedAt: str = ""
        timeline: Optional[List[PositionRevision]] = None

    @dataclass
    class ProgramMeasure(_StdlibModel):
        """Concrete campaign program proposal linked to an axis and dilemmas."""

        id: str
        candidateId: str
        axisId: str
        subTheme: str
        title: str
        summary: str
        sourceTitle: str
        status: str = MeasureStatus.ACTIVE.value
        partyId: Optional[str] = None
        costEstimate: Optional[str] = None
        costSource: Optional[str] = None
        linkedDilemmaIds: List[str] = field(default_factory=list)
        sourceUrl: Optional[str] = None
        archiveUrl: Optional[str] = None

    @dataclass
    class RightOfReply(_StdlibModel):
        """Published right-of-reply statement submitted by a campaign team."""

        date: str
        author: str
        text: str
        dilemmaId: Optional[str] = None
        sourceUrl: Optional[str] = None

    @dataclass
    class ExternalIds(_StdlibModel):
        """Open-data registry identifiers for cross-referencing public records."""

        assembleeId: Optional[str] = None
        senatId: Optional[str] = None
        europarlId: Optional[str] = None
        hatvpId: Optional[str] = None

    @dataclass
    class CoverageStats(_StdlibModel):
        """Summary counts describing how thoroughly a candidate has been sourced."""

        positionedCount: int
        totalDilemmas: int
        withParliamentaryRecord: int
        gapDetectedCount: int

    @dataclass
    class CandidateIndexEntry(_StdlibModel):
        """Lightweight candidate profile stored in `core.json` for fast routing."""

        id: str
        slug: str
        name: str
        shortName: str
        partyId: str
        candidacyStatus: str
        statusLabel: str
        tagline: str
        axes: Dict[str, Optional[Union[int, float]]]
        coverageStats: CoverageStats
        lastVerifiedAt: str
        supportingPartyIds: Optional[List[str]] = None
        endorsementsCount: Optional[int] = None
        endorsementsUpdatedAt: Optional[str] = None
        externalIds: Optional[ExternalIds] = None
        officialProgramUrl: Optional[str] = None
        rightOfReply: Optional[List[RightOfReply]] = None

    @dataclass
    class Axis(_StdlibModel):
        """Policy axis definition with bipolar labels and CSS theme token."""

        id: str
        label: str
        shortLabel: str
        emoji: str
        colorVar: str
        description: str
        leftPole: str
        rightPole: str

    @dataclass
    class DilemmaOption(_StdlibModel):
        """Single answer option within a dilemma with weights across all 6 axes."""

        id: str
        label: str
        axisWeights: Dict[str, Union[int, float]]

    @dataclass
    class Dilemma(_StdlibModel):
        """Policy dilemma card presented to the user during the quiz."""

        id: str
        axisId: str
        themeLabel: str
        title: str
        context: str
        framingAngle: str
        options: List[DilemmaOption]
        secondaryAxisId: Optional[str] = None

    @dataclass
    class CoreDataset(_StdlibModel):
        """Tier-1 core dataset loaded eagerly by the frontend."""

        version: str
        generatedAt: str
        periodAnalyzed: str
        disclaimer: str
        axes: List[Axis]
        dilemmas: List[Dilemma]
        parties: List[PoliticalParty]
        candidates: List[CandidateIndexEntry]
        schemaVersion: str = "2"

    @dataclass
    class ScoringMatrixEntry(_StdlibModel):
        """Compact per-(candidate, dilemma) scoring slice used in Tier-1 ranking."""

        stanceStatus: str
        primaryOptionId: Optional[str]
        optionScores: Dict[str, Union[int, float]] = field(default_factory=dict)
        consistency: str = ConsistencyStatus.NO_PARLIAMENTARY_RECORD.value
        confidence: str = ConfidenceLevel.MEDIUM.value

    @dataclass
    class ScoringMatrix(_StdlibModel):
        """Tier-1 matrix containing only the scores needed to rank all candidates."""

        version: str
        entries: Dict[str, Dict[str, ScoringMatrixEntry]]
        schemaVersion: str = "2"

    @dataclass
    class SplitManifest(_StdlibModel):
        """Manifest file indexing the split dataset version and candidate directories."""

        datasetVersion: str
        generatedAt: str
        periodAnalyzed: str
        candidateIds: List[str]
        schemaVersion: str = "2"

    @dataclass
    class ExtractedClaimDraft(_StdlibModel):
        """Grounded claim emitted by the LLM referencing a specific SourceChunk ID."""

        chunkId: str
        quote: str
        summary: str

    @dataclass
    class LLMExtractionResponse(_StdlibModel):
        """Strict structured output structure excluding optionScores and consistency."""

        stanceStatus: str
        suggestedPrimaryOptionId: Optional[str] = None
        promises: List[ExtractedClaimDraft] = field(default_factory=list)
        practices: List[ExtractedClaimDraft] = field(default_factory=list)
        absenceNote: Optional[str] = None

    @dataclass
    class ReviewDraft(_StdlibModel):
        """Human-review draft saved by `extract.py` before editorial sign-off."""

        promptVersion: str
        candidateId: str
        dilemmaId: str
        stanceStatus: str
        approved: bool = False
        suggestedPrimaryOptionId: Optional[str] = None
        promises: List[Dict[str, Any]] = field(default_factory=list)
        practices: List[Dict[str, Any]] = field(default_factory=list)
        absenceNote: Optional[str] = None
        sourceChunkIds: List[str] = field(default_factory=list)
        verificationPassed: Optional[bool] = None
        verificationErrors: List[str] = field(default_factory=list)
        verificationWarnings: List[str] = field(default_factory=list)


_MODEL_REGISTRY: dict[str, type[Any]] = {
    "PoliticalParty": PoliticalParty,
    "VoteRecord": VoteRecord,
    "SourcedClaim": SourcedClaim,
    "PositionRevision": PositionRevision,
    "CandidatePosition": CandidatePosition,
    "ProgramMeasure": ProgramMeasure,
    "RightOfReply": RightOfReply,
    "CandidateIndexEntry": CandidateIndexEntry,
    "CoreDataset": CoreDataset,
    "ScoringMatrix": ScoringMatrix,
    "SplitManifest": SplitManifest,
    "LLMExtractionResponse": LLMExtractionResponse,
    "ReviewDraft": ReviewDraft,
}

# Pure-stdlib JSON Schema definitions used when Pydantic is not installed.
_STDLIB_JSON_SCHEMAS: dict[str, dict[str, Any]] = {
    "LLMExtractionResponse": {
        "title": "LLMExtractionResponse",
        "type": "object",
        "additionalProperties": False,
        "required": ["stanceStatus", "suggestedPrimaryOptionId", "promises", "practices"],
        "properties": {
            "stanceStatus": {
                "type": "string",
                "enum": [e.value for e in StanceStatus],
            },
            "suggestedPrimaryOptionId": {"type": ["string", "null"]},
            "promises": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["chunkId", "quote", "summary"],
                    "properties": {
                        "chunkId": {"type": "string"},
                        "quote": {"type": "string"},
                        "summary": {"type": "string"},
                    },
                },
            },
            "practices": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["chunkId", "quote", "summary"],
                    "properties": {
                        "chunkId": {"type": "string"},
                        "quote": {"type": "string"},
                        "summary": {"type": "string"},
                    },
                },
            },
            "absenceNote": {"type": ["string", "null"]},
        },
    }
}


def export_json_schema(target: str | type[Any] = "CoreDataset") -> dict[str, Any]:
    """Return a JSON Schema dict for a canonical v2 model.

    Uses Pydantic's `model_json_schema()` when `pydantic` is installed, and falls
    back to a clean pure-stdlib JSON schema representation otherwise.
    """
    if isinstance(target, str):
        cls = _MODEL_REGISTRY.get(target)
        if cls is None:
            raise KeyError(f"Unknown model name: {target!r}")
        name = target
    else:
        cls = target
        name = getattr(target, "__name__", str(target))

    if PYDANTIC_AVAILABLE and hasattr(cls, "model_json_schema"):
        return cls.model_json_schema()

    if name in _STDLIB_JSON_SCHEMAS:
        return _STDLIB_JSON_SCHEMAS[name]

    fields_map = getattr(cls, "__dataclass_fields__", {})
    return {
        "title": name,
        "type": "object",
        "properties": {field_name: {"title": field_name} for field_name in fields_map},
    }
