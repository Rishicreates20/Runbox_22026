#include <bits/stdc++.h>
using namespace std;
int main(){ios::sync_with_stdio(false);cin.tie(nullptr);int n;long long k;cin>>n>>k;vector<long long>a(n);for(auto&x:a)cin>>x;
multiset<long long>w;int lo=0,best=0;for(int i=0;i<n;i++){w.insert(a[i]);while(*w.rbegin()-*w.begin()>k){w.erase(w.find(a[lo++]));}best=max(best,i-lo+1);}cout<<best<<"\n";}
