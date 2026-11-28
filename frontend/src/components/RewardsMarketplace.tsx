import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/use-toast";
import { TokenBalance } from "@/components/TokenBalance";
import { Sparkles, Gift, BookOpen, Heart, Music, HeadphoneOff, Headphones, CheckCircle2, Clock } from "lucide-react";

interface RewardCatalogItem {
  _id: string;
  id?: string;
  name: string;
  description: string;
  category: "music" | "meditation" | "content" | "therapy" | "plant" | "other";
  coinCost: number;
  rewardType: "digital" | "discount" | "session" | "demo";
  isActive: boolean;
  stock: number | null;
  isDemo: boolean;
  alreadyRedeemed?: boolean;
  redeemedAt?: string | null;
  redemptionCode?: string | null;
}

interface RedemptionItem {
  _id: string;
  amount: number;
  description: string;
  createdAt: string;
  metadata?: {
    rewardName?: string;
    category?: string;
    isDemo?: boolean;
    redemptionCode?: string;
  };
  rewardId?: {
    _id: string;
    name: string;
    description: string;
    category: string;
    coinCost: number;
    isDemo: boolean;
  };
}

interface RewardsMarketplaceProps {
  onRedemptionSuccess?: () => void;
}

export function RewardsMarketplace({ onRedemptionSuccess }: RewardsMarketplaceProps) {
  const [loading, setLoading] = useState(true);
  const [rewards, setRewards] = useState<RewardCatalogItem[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionItem[]>([]);
  const [walletBalance, setWalletBalance] = useState(0);
  const [redeeming, setRedeeming] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const { toast } = useToast();

  const fetchStoreData = useCallback(async () => {
    try {
      setLoading(true);
      const [catalogRes, walletRes, redemptionsRes] = await Promise.all([
        api.get("/rewards/catalog"),
        api.get("/rewards/wallet"),
        api.get("/rewards/redemptions"),
      ]);
      setRewards(catalogRes.data.rewards || []);
      setWalletBalance(walletRes.data.balance ?? 0);
      setRedemptions(redemptionsRes.data.redemptions || []);
    } catch (error) {
      console.error("Error fetching rewards store:", error);
      toast({
        title: "Error",
        description: "Could not load the MoodCoins Rewards Store",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchStoreData();
  }, [fetchStoreData]);

  const handleRedeem = async (reward: RewardCatalogItem) => {
    const rewardId = reward._id || reward.id || "";
    if (!rewardId) return;

    if (walletBalance < reward.coinCost) {
      toast({
        title: "Insufficient MoodCoins",
        description: `You need ${reward.coinCost - walletBalance} more MC to redeem "${reward.name}".`,
        variant: "destructive",
      });
      return;
    }

    try {
      setRedeeming(rewardId);
      const idempotencyKey = `${rewardId}-${Date.now()}`;
      const response = await api.post("/rewards/redeem", {
        rewardId,
        idempotencyKey,
      });

      toast({
        title: "Reward Redeemed!",
        description: response.data.message,
      });

      setRefreshCounter((prev) => prev + 1);
      window.dispatchEvent(new Event("moodcoins:updated"));
      await fetchStoreData();
      onRedemptionSuccess?.();
    } catch (error: any) {
      console.error("Error redeeming reward:", error);
      toast({
        title: "Redemption Failed",
        description: error.response?.data?.message || "Could not redeem reward",
        variant: "destructive",
      });
    } finally {
      setRedeeming(null);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "music":
        return <Music className="h-5 w-5 text-wellness-blue" />;
      case "meditation":
        return <Headphones className="h-5 w-5 text-wellness-teal" />;
      case "content":
        return <BookOpen className="h-5 w-5 text-wellness-yellow" />;
      case "therapy":
        return <Heart className="h-5 w-5 text-wellness-purple" />;
      default:
        return <Gift className="h-5 w-5 text-wellness-green" />;
    }
  };

  const filterRewardsByCategory = (category: string) => {
    if (category === "all") return rewards;
    if (category === "audio") {
      return rewards.filter((r) => r.category === "music" || r.category === "meditation");
    }
    return rewards.filter((r) => r.category === category);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <TokenBalance showDetails={true} refreshTrigger={refreshCounter} />
        <Card>
          <CardContent className="pt-6">
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-wellness-yellow"></div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <TokenBalance showDetails={true} refreshTrigger={refreshCounter} />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center">
              <Sparkles className="w-5 h-5 mr-2 text-wellness-yellow" />
              <CardTitle>MoodCoins Rewards Store</CardTitle>
            </div>
            <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
              Demo Pricing & Catalog
            </Badge>
          </div>
          <CardDescription>
            Redeem your MoodCoins (MC) for wellness perks. Third-party services are marked as demo rewards until external partner integrations are configured.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="all">
            <TabsList className="grid grid-cols-4 mb-4">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="audio">Audio</TabsTrigger>
              <TabsTrigger value="content">Ebooks</TabsTrigger>
              <TabsTrigger value="therapy">Therapy</TabsTrigger>
            </TabsList>

            {["all", "audio", "content", "therapy"].map((category) => (
              <TabsContent key={category} value={category}>
                {filterRewardsByCategory(category).length === 0 ? (
                  <p className="text-center text-gray-500 py-6">
                    No rewards available in this category
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filterRewardsByCategory(category).map((reward) => {
                      const rewardId = reward._id || reward.id || "";
                      const hasEnough = walletBalance >= reward.coinCost;
                      const outOfStock = reward.stock !== null && reward.stock <= 0;
                      const isDisabled =
                        redeeming === rewardId ||
                        Boolean(reward.alreadyRedeemed) ||
                        outOfStock ||
                        !hasEnough;

                      return (
                        <Card key={rewardId} className="flex flex-col justify-between">
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center">
                                {getCategoryIcon(reward.category)}
                                <CardTitle className="text-lg ml-2">{reward.name}</CardTitle>
                              </div>
                              <span className="text-sm font-bold text-wellness-yellow-dark whitespace-nowrap">
                                {reward.coinCost} MC
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {reward.isDemo && (
                                <Badge variant="secondary" className="text-xs">
                                  Demo Reward
                                </Badge>
                              )}
                              {reward.stock !== null && (
                                <Badge variant="outline" className="text-xs">
                                  {reward.stock} left
                                </Badge>
                              )}
                              {reward.alreadyRedeemed && (
                                <Badge className="text-xs bg-wellness-green text-white">
                                  Redeemed
                                </Badge>
                              )}
                            </div>
                          </CardHeader>
                          <CardContent>
                            <p className="text-gray-600 text-sm">{reward.description}</p>
                            {reward.alreadyRedeemed && reward.redemptionCode && (
                              <p className="text-xs text-wellness-green-dark font-medium mt-2">
                                Voucher Code: {reward.redemptionCode}
                              </p>
                            )}
                          </CardContent>
                          <CardFooter>
                            <Button
                              onClick={() => handleRedeem(reward)}
                              disabled={isDisabled}
                              className="w-full bg-wellness-yellow hover:bg-wellness-yellow-dark text-white disabled:opacity-60"
                            >
                              {redeeming === rewardId ? (
                                <div className="flex items-center">
                                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                                  Redeeming...
                                </div>
                              ) : reward.alreadyRedeemed ? (
                                "Already Redeemed"
                              ) : outOfStock ? (
                                "Out of Stock"
                              ) : !hasEnough ? (
                                `Need ${reward.coinCost - walletBalance} more MC`
                              ) : (
                                `Redeem for ${reward.coinCost} MC`
                              )}
                            </Button>
                          </CardFooter>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>

      {/* Redemption History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center text-lg">
            <CheckCircle2 className="w-5 h-5 mr-2 text-wellness-green" />
            Redemption History
          </CardTitle>
          <CardDescription>
            Rewards you have redeemed with your MoodCoins
          </CardDescription>
        </CardHeader>
        <CardContent>
          {redemptions.length === 0 ? (
            <p className="text-center text-gray-500 py-4">
              You haven't redeemed any rewards yet.
            </p>
          ) : (
            <div className="space-y-3">
              {redemptions.map((item) => (
                <div
                  key={item._id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between border rounded-md p-3 gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-gray-900">
                        {item.rewardId?.name || item.metadata?.rewardName || item.description}
                      </span>
                      {(item.rewardId?.isDemo ?? item.metadata?.isDemo) && (
                        <Badge variant="secondary" className="text-xs">
                          Demo
                        </Badge>
                      )}
                      {item.metadata?.redemptionCode && (
                        <Badge variant="outline" className="text-xs font-mono">
                          {item.metadata.redemptionCode}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center text-xs text-gray-500 mt-1">
                      <Clock className="h-3 w-3 mr-1" />
                      {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-sm font-semibold text-red-500 whitespace-nowrap">
                    -{item.amount} MC
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
