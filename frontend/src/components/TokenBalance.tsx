import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { Coins, TrendingUp, ShoppingBag, Flame } from "lucide-react";

interface TokenBalanceProps {
  collapsed?: boolean;
  showDetails?: boolean;
  refreshTrigger?: number;
}

interface WalletData {
  balance: number;
  lifetimeEarned: number;
  lifetimeRedeemed: number;
  claimedStreakMilestones?: number[];
  streak?: {
    count: number;
    nextMilestone: number | null;
    rewardCoins: number;
    daysRemaining: number;
  };
}

export function TokenBalance({ showDetails = false, refreshTrigger = 0 }: TokenBalanceProps) {
  const [loading, setLoading] = useState(true);
  const [walletData, setWalletData] = useState<WalletData>({
    balance: 0,
    lifetimeEarned: 0,
    lifetimeRedeemed: 0,
  });

  const fetchWallet = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get("/rewards/wallet");
      setWalletData({
        balance: response.data.balance ?? 0,
        lifetimeEarned: response.data.lifetimeEarned ?? 0,
        lifetimeRedeemed: response.data.lifetimeRedeemed ?? 0,
        claimedStreakMilestones: response.data.claimedStreakMilestones ?? [],
        streak: response.data.streak,
      });
    } catch (error) {
      console.error("Error fetching MoodCoins wallet:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet, refreshTrigger]);

  useEffect(() => {
    const handleUpdated = () => {
      fetchWallet();
    };
    window.addEventListener("moodcoins:updated", handleUpdated);
    return () => window.removeEventListener("moodcoins:updated", handleUpdated);
  }, [fetchWallet]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-xl flex items-center">
            <Coins className="w-5 h-5 mr-2 text-wellness-yellow" />
            MoodCoins Wallet
          </CardTitle>
          <Badge variant="outline" className="bg-wellness-yellow/10 text-wellness-yellow-dark border-wellness-yellow/40">
            MC
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center justify-center py-2">
          {loading ? (
            <div className="h-10 w-10 flex items-center justify-center">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-wellness-yellow"></div>
            </div>
          ) : (
            <>
              <p className="text-3xl font-bold text-wellness-yellow-dark flex items-baseline">
                {walletData.balance}
                <span className="ml-1.5 text-sm font-medium text-gray-500">MC</span>
              </p>

              {showDetails && (
                <div className="w-full grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-gray-100">
                  <div className="bg-wellness-green/10 rounded-md p-2.5 text-center">
                    <div className="flex items-center justify-center text-xs text-gray-600 mb-0.5">
                      <TrendingUp className="w-3.5 h-3.5 mr-1 text-wellness-green" />
                      Lifetime Earned
                    </div>
                    <p className="font-semibold text-wellness-green-dark">
                      {walletData.lifetimeEarned} MC
                    </p>
                  </div>
                  <div className="bg-wellness-purple/10 rounded-md p-2.5 text-center">
                    <div className="flex items-center justify-center text-xs text-gray-600 mb-0.5">
                      <ShoppingBag className="w-3.5 h-3.5 mr-1 text-wellness-purple" />
                      Lifetime Redeemed
                    </div>
                    <p className="font-semibold text-wellness-purple-dark">
                      {walletData.lifetimeRedeemed} MC
                    </p>
                  </div>
                </div>
              )}

              {showDetails && walletData.streak && (
                <div className="w-full mt-3 bg-wellness-blue/10 rounded-md p-2.5 flex items-center justify-between text-xs text-gray-700">
                  <span className="flex items-center font-medium">
                    <Flame className="w-3.5 h-3.5 mr-1 text-orange-500" />
                    Current Streak: {walletData.streak.count} day{walletData.streak.count !== 1 ? "s" : ""}
                  </span>
                  <span>
                    {walletData.streak.nextMilestone
                      ? `Next: ${walletData.streak.nextMilestone}d (+${walletData.streak.rewardCoins} MC)`
                      : "All streak bonuses unlocked"}
                  </span>
                </div>
              )}

              <p className="text-xs text-center mt-3 text-gray-500">
                Earn MoodCoins from daily journals, wellness games, eligible activities, and 5/10-day streaks.
              </p>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
