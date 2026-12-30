#include <bits/stdc++.h>
using namespace std;
int main(){ios::sync_with_stdio(false);cin.tie(nullptr);int n;cin>>n;long long a=LLONG_MIN/4,b=0;for(int i=0;i<n;i++){long long c;cin>>c;long long cur=c+max(a,b);a=b;b=cur;}cout<<b<<"\n";}
