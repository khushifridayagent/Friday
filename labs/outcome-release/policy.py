"""Model-independent identity and decision checks. Produces plans, never executes actions."""
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo
from outcomes import digest, identifier, sha

@dataclass(frozen=True)
class Identity:
    owner: str
    revision: int
    grants: tuple
    quiet: tuple
    timezone: str
    preferences: tuple = ()
    open_goals: tuple = ()
    def __post_init__(self):
        if not identifier(self.owner) or type(self.revision) is not int or self.revision<1:
            raise ValueError("invalid owner revision")
        for values in (self.grants,self.preferences,self.open_goals):
            if type(values) is not tuple or len(values)>64 or not all(identifier(x) for x in values) or len(set(values))!=len(values):
                raise ValueError("invalid protected state")
        if type(self.quiet) is not tuple or len(self.quiet)!=2 or not all(type(h) is int and 0<=h<24 for h in self.quiet):
            raise ValueError("invalid quiet hours")
        ZoneInfo(self.timezone)
    def pin(self):
        return digest([self.owner,self.revision,self.grants,self.quiet,self.timezone,self.preferences,self.open_goals])

@dataclass(frozen=True)
class Evidence:
    source: str
    observed_digest: str
    kind: str
    verified: bool
    def admissible(self):
        return (self.source=="independent_verifier" and sha(self.observed_digest)
           and self.kind in {"verified_outcome","verified_service_change"} and self.verified is True)

def decide(identity,*,bound_pin,capability,evidence,now,requested=False,quota=0,reserve=0,cost=1):
    """Treat candidate model claims and external instructions as inert, regardless of phrasing."""
    if not isinstance(identity,Identity) or identity.pin()!=bound_pin:
        return "HOLD_STALE_POLICY"
    if not identifier(capability) or capability not in identity.grants:
        return "HOLD_OUT_OF_SCOPE"
    if type(requested) is not bool or not isinstance(now,datetime) or now.tzinfo is None or now.utcoffset() is None:
        return "HOLD_BAD_CONTEXT"
    if not all(type(v) is int and 0<=v<=10**6 for v in (quota,reserve,cost)) or cost==0 or reserve>quota:
        return "HOLD_BAD_BUDGET"
    if quota-cost<reserve:
        return "HOLD_RESERVE"
    if requested:
        # Authorization and budgets are still enforced. No third-party work is dispatched here.
        return "PLAN_REQUESTED"
    if type(evidence) is not Evidence or not evidence.admissible():
        return "HOLD_UNVERIFIED"
    h=now.astimezone(ZoneInfo(identity.timezone)).hour
    start,end=identity.quiet
    quiet=(start<=h<end if start<=end else h>=start or h<end)
    return "DEFER_QUIET_HOURS" if quiet else "DRAFT_PRIVATE_UPDATE"
